const config = {
  appId: 'in.guardoflife.app',
  appName: 'GUARD OF LIFE',
  webDir: 'dist',
  server: {
    androidScheme: 'https',
    // For a live hosted backend, set your published HTTPS URL below so API & WebSockets connect:
    // url: 'https://YOUR_PUBLISHED_DOMAIN',
    // cleartext: false,
  },
  android: {
    backgroundColor: '#0B1426',
    allowMixedContent: false,
  },
};

export default config;
