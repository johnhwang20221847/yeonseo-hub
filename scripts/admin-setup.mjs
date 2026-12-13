#!/usr/bin/env node
// 관리자 계정 설정: 직접 정한 이메일과 비밀번호를 받아 .env.local 에 저장합니다.
// 비밀번호 원문은 저장하지 않고 scrypt 해시만 저장합니다.
//
// 실행: npm run admin:setup
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import readline from 'node:readline';
import { fileURLToPath } from 'node:url';
import { hashPassword, normalizeEmail } from '../server/auth.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const ENV_FILE = path.join(ROOT, '.env.local');
const KEYS = ['ADMIN_EMAIL', 'ADMIN_PASSWORD_HASH', 'ADMIN_SESSION_SECRET'];

function ask(question) {
  return new Promise((resolve) => {
    const rl = readline.createInterface({ input: process.stdin, output: process.stdout, terminal: true });
    rl.question(question, (answer) => {
      rl.close();
      resolve(answer);
    });
  });
}

// 입력하는 비밀번호가 화면에 보이지 않게 직접 키 입력을 읽음
function askHidden(question) {
  return new Promise((resolve) => {
    const { stdin, stdout } = process;
    let value = '';
    const finish = () => {
      stdin.off('data', onData);
      stdin.setRawMode(false);
      stdin.pause();
      stdout.write('\n');
      resolve(value);
    };
    const onData = (chunk) => {
      if (chunk.startsWith('\u001b')) return; // 방향키 등은 무시
      for (const ch of chunk) {
        if (ch === '\r' || ch === '\n' || ch === '\u0004') return finish();
        if (ch === '\u0003') {
          stdin.setRawMode(false);
          stdout.write('\n');
          process.exit(130);
        }
        if (ch === '\u007f' || ch === '\b') value = [...value].slice(0, -1).join('');
        else if (ch >= ' ') value += ch;
      }
    };
    stdout.write(question);
    stdin.setEncoding('utf8');
    stdin.setRawMode(true);
    stdin.resume();
    stdin.on('data', onData);
  });
}

async function main() {
  if (!process.stdin.isTTY) {
    console.error('터미널에서 직접 실행해 주세요: npm run admin:setup');
    process.exit(1);
  }

  console.log('\n관리자 계정 설정');
  console.log('관리자 페이지(/admin)에 들어갈 때 쓸 이메일과 비밀번호를 정해 주세요.\n');

  const email = normalizeEmail(await ask('관리자 이메일: '));
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    console.error('이메일 형식이 올바르지 않아요.');
    process.exit(1);
  }

  const password = await askHidden('비밀번호 (10자 이상, 입력해도 화면에 보이지 않아요): ');
  if (password.length < 10) {
    console.error('비밀번호는 10자 이상으로 정해 주세요.');
    process.exit(1);
  }
  const confirm = await askHidden('비밀번호 확인: ');
  if (password !== confirm) {
    console.error('두 비밀번호가 서로 달라요. 다시 실행해 주세요.');
    process.exit(1);
  }

  const values = {
    ADMIN_EMAIL: email,
    ADMIN_PASSWORD_HASH: hashPassword(password),
    ADMIN_SESSION_SECRET: crypto.randomBytes(32).toString('hex'),
  };

  // 기존 .env.local 의 다른 설정(ANTHROPIC_API_KEY 등)은 그대로 두고 관리자 항목만 바꿈
  const existing = fs.existsSync(ENV_FILE) ? fs.readFileSync(ENV_FILE, 'utf8').split(/\r?\n/) : [];
  const kept = existing.filter((line) => !KEYS.some((key) => line.startsWith(`${key}=`)));
  while (kept.length && kept[kept.length - 1].trim() === '') kept.pop();
  const lines = [...kept, ...(kept.length ? [''] : []), '# 관리자 계정 (npm run admin:setup 으로 생성)', ...KEYS.map((key) => `${key}=${values[key]}`), ''];
  fs.writeFileSync(ENV_FILE, lines.join('\n'), { mode: 0o600 });
  fs.chmodSync(ENV_FILE, 0o600); // 이미 있던 파일도 본인만 읽을 수 있게

  console.log('\n.env.local 에 저장했어요. 로컬 개발 서버(npm run dev)에는 바로 적용돼요. 관리자 페이지를 새로고침해 주세요.');
  console.log('\n배포 사이트(Netlify)에서도 쓰려면 Site configuration → Environment variables 에');
  console.log('아래 세 줄을 그대로 추가하고(Scopes에 Functions 포함), 다시 배포해 주세요.\n');
  for (const key of KEYS) console.log(`${key}=${values[key]}`);
  console.log('');
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
