import { ROOM_CODE } from './rooms';

interface TelegramWebApp {
  initDataUnsafe?: { start_param?: string; user?: { id: number } };
  Serverless?: {
    call<T>(name: string, input: object, callback: (error: { message: string; type?: string; parameters?: { status?: number } } | null, result: T) => void): void;
  };
  ready(): void;
}

declare global {
  interface Window { Telegram?: { WebApp?: TelegramWebApp } }
}

export function prepareTelegramLaunch() {
  const app = window.Telegram?.WebApp;
  const url = new URL(window.location.href);
  if (!url.hash.startsWith('#/')) {
    const start = url.searchParams.get('tgWebAppStartParam') ?? app?.initDataUnsafe?.start_param;
    const code = start?.startsWith('room_') ? start.slice(5) : '';
    url.searchParams.delete('tgWebAppStartParam');
    url.hash = ROOM_CODE.test(code) ? `/room/${code.toUpperCase()}` : '/';
    window.history.replaceState(null, '', url);
  }
  app?.ready();
}
