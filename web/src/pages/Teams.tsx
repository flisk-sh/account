// The people in a team, and the invitations (flisk-sh/connectors ADR 0176). The Worker asks Login, which checks every change.
import { useCallback, useEffect, useState } from 'react';
import { AlertDialog } from '@astryxdesign/core/AlertDialog';
import { Avatar } from '@astryxdesign/core/Avatar';
import { Banner } from '@astryxdesign/core/Banner';
import { Button } from '@astryxdesign/core/Button';
import { Card } from '@astryxdesign/core/Card';
import { Collapsible } from '@astryxdesign/core/Collapsible';
import { List, ListItem } from '@astryxdesign/core/List';
import { Selector } from '@astryxdesign/core/Selector';
import { HStack, StackItem, VStack } from '@astryxdesign/core/Stack';
import { Heading, Text } from '@astryxdesign/core/Text';
import { TextInput } from '@astryxdesign/core/TextInput';
import { UsersIcon } from '@heroicons/react/24/outline';
import { Page } from '../../kit/Page.tsx';
import { call, CallError, signInUrl, useSession, wordsOf } from '../../kit/session.tsx';
import { Empty, Failed, LoadingRows } from '../../kit/states.tsx';

interface Member { github_id: number; name: string; role: string }
interface Invite extends Member { expires: string }
interface Change { at: string; by?: string; what: string; name?: string; github_id: number; role?: string }
interface Team { id: string; name: string; role: string; unread?: boolean; members: Member[]; invites?: Invite[]; changes?: Change[] }
interface Data { teams: Team[]; invites: { id: string; name: string; role: string; expires: string }[] }
type Act = (team: string, change: { do: string; name?: string; role?: string; id?: number }) => Promise<boolean>;
type Ask = (question: { title: string; detail: string; action: string; run: () => Promise<boolean> }) => void;

const ROLES = [{ value: 'member', label: 'Member' }, { value: 'admin', label: 'Admin' }];
const roleName = (role: string) => ROLES.find((r) => r.value === role)?.label ?? role;
const day = (at: string) => String(at).slice(0, 10);
const picture = (name: string) => <Avatar src={`https://github.com/${name}.png?size=64`} name={name} size="sm" tooltip={false} aria-hidden="true" />;
const DONE: Record<string, string> = { invite: 'Invited. They accept on this page, signed in with that GitHub account.', uninvite: 'The invitation is ended.', role: 'The role is changed.', remove: 'Removed from the team.', leave: 'You left the team.', accept: 'You are in the team.', decline: 'Declined.' };

function InviteForm({ team, act, isBusy }: { team: Team; act: Act; isBusy: boolean }) {
  const [name, setName] = useState('');
  const [role, setRole] = useState('member');
  const send = async () => { if (!isBusy && name.trim() && await act(team.id, { do: 'invite', name: name.trim(), role })) setName(''); };
  return (
    <HStack gap={2} vAlign="end" wrap="wrap">
      <StackItem size="fill"><TextInput label="Invite by GitHub name" value={name} onChange={setName} onEnter={send} autoComplete="off" autoCapitalize="off" /></StackItem>
      <Selector label="Role" options={ROLES} value={role} onChange={(v) => setRole(v ?? 'member')} />
      <Button label="Invite" variant="primary" isDisabled={!name.trim() || isBusy} onClick={send} />
    </HStack>
  );
}

function TeamCard({ team, me, act, ask, isBusy }: { team: Team; me: number; act: Act; ask: Ask; isBusy: boolean }) {
  const isAdmin = team.role === 'admin';
  return (
    <Card padding={5}>
      <VStack gap={4}>
        <Heading level={2}>{team.name}</Heading>
        <List hasDividers header="People">
          {team.members.map((m) => (
            <ListItem key={m.github_id} startContent={picture(m.name)} label={m.github_id === me ? `${m.name} (you)` : m.name} description={roleName(m.role)}
              endContent={(
                <HStack gap={2} vAlign="center">
                  {isAdmin && <Selector label={`Role of ${m.name}`} isLabelHidden size="sm" options={ROLES} value={m.role} isDisabled={isBusy} onChange={(v) => { if (v && v !== m.role) void act(team.id, { do: 'role', id: m.github_id, role: v }); }} />}
                  {m.github_id === me
                    ? <Button label={`Leave ${team.name}`} size="sm" variant="ghost" isDisabled={isBusy} onClick={() => ask({ title: `Leave ${team.name}?`, detail: 'You stop seeing what this team has. An admin can invite you again.', action: 'Leave', run: () => act(team.id, { do: 'leave' }) })}>Leave</Button>
                    : isAdmin && <Button label={`Remove ${m.name}`} size="sm" variant="ghost" isDisabled={isBusy} onClick={() => ask({ title: `Remove ${m.name}?`, detail: `${m.name} stops seeing what ${team.name} has.`, action: 'Remove', run: () => act(team.id, { do: 'remove', id: m.github_id }) })}>Remove</Button>}
                </HStack>
              )} />
          ))}
        </List>
        {!!team.invites?.length && (
          <List hasDividers header="Invited">
            {team.invites.map((i) => (
              <ListItem key={i.github_id} startContent={picture(i.name)} label={i.name} description={<Text type="supporting">{`${roleName(i.role)}, until ${day(i.expires)}`}</Text>}
                endContent={<Button label={`End the invitation of ${i.name}`} size="sm" variant="ghost" isDisabled={isBusy} onClick={() => void act(team.id, { do: 'uninvite', id: i.github_id })}>End invitation</Button>} />
            ))}
          </List>
        )}
        {isAdmin && <InviteForm team={team} act={act} isBusy={isBusy} />}
        {!!team.changes?.length && (
          <Collapsible trigger="Latest changes (up to 100, from the last 90 days)" defaultIsOpen={false}>
            <VStack gap={1}>
              {team.changes.map((c, n) => <Text key={n} type="supporting">{[day(c.at), c.by ?? 'a deleted user', c.what, c.name ?? `GitHub ${c.github_id}`, c.role].filter(Boolean).join(' · ')}</Text>)}
            </VStack>
          </Collapsible>
        )}
      </VStack>
    </Card>
  );
}

export default function Teams() {
  const { who } = useSession();
  const [data, setData] = useState<Data | null>(null);
  const [failed, setFailed] = useState('');
  const [said, setSaid] = useState<{ status: 'success' | 'error'; title: string } | null>(null);
  const [isBusy, setIsBusy] = useState(false);
  const [question, setQuestion] = useState<Parameters<Ask>[0] | null>(null);

  const load = useCallback(async () => {
    try { setData(await call<Data>('/api/teams')); setFailed(''); }
    catch (e) {
      // The sign-in ended: sign in again and come back.
      if (e instanceof CallError && e.status === 401) location.assign(signInUrl('/teams'));
      else setFailed(wordsOf(e));
    }
  }, []);
  useEffect(() => { void load(); }, [load]);

  const act: Act = async (team, change) => {
    setIsBusy(true);
    setSaid(null);
    let isDone = false;
    try {
      await call('/api/teams', { method: 'POST', body: { team, ...change } });
      setSaid({ status: 'success', title: DONE[change.do] ?? 'Done.' });
      isDone = true;
    } catch (e) { setSaid({ status: 'error', title: wordsOf(e) }); }
    await load();
    setIsBusy(false);
    return isDone;
  };

  return (
    <Page title="Teams" about="A team lets several people see the same things on Flisk. A member sees them. An admin also changes them, and invites and removes people." width="mixed">
      <VStack gap={4}>
        {said && <Banner status={said.status} title={said.title} isDismissable onDismiss={() => setSaid(null)} />}
        {failed && <Failed message={failed} onRetry={load} />}
        {!data && !failed && <LoadingRows label="Loading your teams" />}
        {data?.invites.map((i) => (
          <Banner key={i.id} status="info" title={`You are invited to ${i.name}`} description={`As ${roleName(i.role).toLowerCase()}, until ${day(i.expires)}. The others in the team see your GitHub name.`}
            endContent={<HStack gap={2}><Button label="Accept" size="sm" variant="primary" isDisabled={isBusy} onClick={() => void act(i.id, { do: 'accept' })} /><Button label="Decline" size="sm" isDisabled={isBusy} onClick={() => void act(i.id, { do: 'decline' })} /></HStack>} />
        ))}
        {data && !data.teams.length && !data.invites.length && <Empty icon={UsersIcon} title="You are in no team" message="An admin of a team can invite you with your GitHub name. Making a new team is not open yet." />}
        {data?.teams.map((t) => (t.unread
          ? <Failed key={t.id ?? t.name} title={`${t.name} could not be read now`} message="Login did not answer for this team." onRetry={load} />
          : <TeamCard key={t.id} team={t} me={who?.id ?? 0} act={act} ask={setQuestion} isBusy={isBusy} />))}
      </VStack>
      <AlertDialog isOpen={question !== null} onOpenChange={(o) => { if (!o) setQuestion(null); }} title={question?.title ?? ''} description={question?.detail ?? ''} actionLabel={question?.action ?? ''}
        onAction={() => { const run = question?.run; setQuestion(null); void run?.(); }} />
    </Page>
  );
}
