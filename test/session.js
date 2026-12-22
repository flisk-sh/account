// A signed-in person for the tests: the same cookie a sign-in through login.flisk.si gives.
import { auth } from '../src/auth.js';

export const sessionCookie = async (login, now) => (await auth.cookie({ PUBLIC_ORIGIN: 'https://account.flisk.si', SESSION_SECRET: 'long-secret' }, { login, id: 4242 }, now)).split(';')[0];
