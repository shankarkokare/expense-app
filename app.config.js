// app.json plus the Firebase Android file when the build has it (needed for notifications when the app is closed)
const fs = require('fs');

module.exports = ({ config }) => {
  if (fs.existsSync('./google-services.json')) config.android = { ...config.android, googleServicesFile: './google-services.json' };
  return config;
};
