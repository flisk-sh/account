// The Flisk Account screens that are made with the portal kit: today the Team page. The other items of the menu are pages of the
// Worker, so their screens only go there.
import { BookOpenIcon, ClockIcon, CircleStackIcon, CodeBracketIcon, DocumentTextIcon, ShieldCheckIcon, UserCircleIcon, UsersIcon } from '@heroicons/react/24/outline';
import { definePortal } from './kit/config.ts';
import { leaveTo } from './src/pages/Leave.tsx';
import Teams from './src/pages/Teams.tsx';

export default definePortal({
  name: 'Flisk Account',
  slug: 'account',
  icon: UserCircleIcon,
  picture: 'login',
  color: 'green',
  menu: [
    { title: 'Account', isTitleHidden: true, items: [
      { label: 'Your account', to: '/', icon: UserCircleIcon, picture: 'login' },
      { label: 'Waiting changes', to: '/waiting', icon: ClockIcon, picture: 'checks' },
      { label: 'Teams', to: '/teams', icon: UsersIcon, picture: 'fleet' },
      { label: 'Your data', to: '/your-data', icon: CircleStackIcon, picture: 'stack' },
      { label: 'Docs', to: '/docs', icon: BookOpenIcon, picture: 'library' },
    ] },
  ],
  screens: [
    { path: '/teams', title: 'Teams', page: Teams, words: ['members', 'invite', 'admin'], needsSignIn: true },
    { path: '/', title: 'Your account', page: leaveTo('/'), words: ['agents', 'connections'] },
    { path: '/waiting', title: 'Waiting changes', page: leaveTo('/waiting'), words: ['approve'] },
    { path: '/your-data', title: 'Your data', page: leaveTo('/your-data'), words: ['delete', 'copy', 'download'] },
    { path: '/docs', title: 'Docs', page: leaveTo('/docs'), words: ['sign in'] },
  ],
  links: [
    { label: 'Source', href: 'https://github.com/flisk-sh/account', icon: CodeBracketIcon },
    { label: 'Privacy', href: 'https://flisk.si/privacy/', icon: ShieldCheckIcon },
    { label: 'Terms', href: 'https://flisk.si/terms/', icon: DocumentTextIcon },
  ],
});
