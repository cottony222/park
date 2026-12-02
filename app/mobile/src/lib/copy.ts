// 화면 문구는 app/shared/copy/ko.json에서만 가져온다. 문구 검사: node app/tools/check_copy.mjs
import ko from '../../../shared/copy/ko.json';
import { config } from './config.ts';
import { josa } from './josa.ts';

type Key = Exclude<keyof typeof ko, '$comment'>;

export function t(key: Key, params: Record<string, string | number> = {}): string {
  const all: Record<string, string | number> = { appName: config.appName, mascotName: config.mascotName, ...params };
  return (ko[key] as string).replace(/\{(\w+)(?::([가-힣]+))?\}/g, (m, name: string, particle?: string) => {
    if (!(name in all)) return m;
    const word = String(all[name]);
    return particle ? josa(word, particle) : word;
  });
}
