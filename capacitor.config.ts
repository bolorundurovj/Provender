import { type CapacitorConfig } from '@capacitor/cli';

const config: CapacitorConfig = {
  appId: 'app.provender',
  appName: 'Provender',
  webDir: 'dist/provender/browser',
  android: {
    allowMixedContent: false,
  },
};

export default config;
