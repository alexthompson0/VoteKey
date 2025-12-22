import { getDefaultConfig } from '@rainbow-me/rainbowkit';
import { sepolia } from 'wagmi/chains';

export const config = getDefaultConfig({
  appName: 'VoteKey',
  projectId: '7a7ef74c6c0141ac5b6be0eaa6b3fa2b',
  chains: [sepolia],
  ssr: false,
});
