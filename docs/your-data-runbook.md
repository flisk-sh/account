# When a person asks for their data, or for its deletion

By hand, until the page of [connectors ADR 0136](https://github.com/flisk-sh/connectors/blob/main/docs/adr/0136-download-and-delete-my-data.md) covers every service. Requests arrive as issues in this repository, from the links on `account.flisk.si/your-data`. Answer within one month.

## 1. Know who asks

- The author of the issue is the person. Note the author's **GitHub id** (`https://api.github.com/users/<name>`), not only the name.
- A GitHub name can pass to someone else. Look at `created_at` in that same answer: rows older than the GitHub account belong to an earlier owner of the name. Do not send or delete them.
- The issue is public. Never write in it what a service keeps, not even that it keeps something. Agree on a private way first.

## 2. Go through every service

| Service | Finds a person by | Where |
| --- | --- | --- |
| platform | GitHub id | one Durable Object for each person. The person can press "Delete my data" |
| ship | name | `projects`, `user_keys`, `short_names` |
| fleet | name | `fleet_keys`, `fleet_pods`, `fleet_calls`, `fleet_limits`, `fleet_provider_keys`, `fleet_prefs` |
| connectors | name | `grants`, `pending`, `fleet_pods`, `auto_repos`, `agent_connections` |
| business | GitHub id | their sites and plans. It has its own delete |
| chat | name | `sites`, `videos`, `images`, `ai_settings`, `github_tokens`, `linear_tokens`, `connector_grants`, `pods`, `user_days` |
| host | GitHub id (`host_people`) | `host_keys`, `host_provider_keys`, `host_hosts`, `host_prefs`, `host_people`. Stop the computers first, with the person's hosting key |
| analytics | name (`owner`) | `sites`, `tokens`, `owner_marks`, `hidden_visits`, and the visits of those sites |
| inference | GitHub id (`users.id`) | `users`, `keys`, `provider_keys`, `key_days`, `fallback_days`, `vision_days`, `stt_days`, and the old copy in `kv` |
| search | GitHub id (`user_id`) | `keys`, `usage`, `owners`, `claims`, and the pages of sites that nobody else added |
| usage | GitHub id (the name of the object) | One object for each person: `days` and `ids` |
| grow | GitHub id (`gh_<id>`) | `users`, `sites`, `plans`, `listings`, `leads`, `feedback`, and the tables of each site |
| founder | its own user row | `users`, `businesses`, and the tables of each business. It has an export for each business |
| jobs | GitHub id (`gh_<id>`) | `agents`, `jobs`, `events` |
| learn | GitHub id | exam results and the questions seen. It has its own delete |
| login | GitHub id (`identities.subject`, with `provider = 'github'`) | `identities`, `users`, `team_members`, `team_invites`, `team_changes` (a team with only this person goes too). Always delete here **last**: after it, nobody knows whose the other rows are |
| voto | its own account row | `account`, `listing`, and the tables of each listing |

`account` keeps nothing about a person on a server. Read the schema of each service again before you start: this table is from 2026-12-23.

## 3. A copy

Platform, Ship, Connectors, Chat, Host, Inference, Search, Usage, Fleet and Login give their part at once: the person signs in on `account.flisk.si/your-data` and presses Download. For the other services, send what each one has, as JSON. **Never send a secret**: say that a key exists and when it was added.

## 4. A deletion

Platform, Ship, Connectors, Chat, Host, Inference, Search, Usage, Fleet and Login: the person signs in on `account.flisk.si/your-data`, presses Delete and types their GitHub name. The rest is by hand.

In this order, for each service:

1. Stop what runs or costs money: computers, deploys. If this fails, stop here and fix it.
2. Take back the access given to Flisk at other companies, where they offer a way.
3. Take public pages offline.
4. Delete the rows.

Do Fleet after the other services: they stop their computers through it, and it writes that down. Host comes after Fleet, because Fleet can run computers on a machine that Host started. Login comes at the very end.

There is no undo, so send the copy first if the person wants one.

## 5. Answer

Say which services are done and which are not. Never "all deleted" when one is not. Say what stays: public names on Ship are held for 30 days, the history of pages published through GitHub is public, and provider backups expire later. Then close the issue.
