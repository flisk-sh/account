// Sign-in through login.flisk.si. The code is shared by every Flisk site and changed only in flisk-sh/gel.
import { fliskSession } from './flisk-session.js';

export const auth = fliskSession({ slug: 'account', days: 30, donePath: '/auth' });
