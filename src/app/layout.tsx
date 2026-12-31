import type { Metadata } from 'next';
import './globals.css';
import './companion.css';
import './studio.css';
import './companionship.css';
import './social.css';
import { EffectsProvider } from '@/components/effects';
import { ConfirmProvider } from '@/components/confirm';

export const metadata: Metadata = {
  title: 'PuffPal',
  description: '和不同性格的 AI 伙伴聊天，回顾你们聊过的事。',
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="zh-CN">
      <body><EffectsProvider><ConfirmProvider>{children}</ConfirmProvider></EffectsProvider></body>
    </html>
  );
}
