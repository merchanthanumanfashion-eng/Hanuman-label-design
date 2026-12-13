module.exports = {
  apps: [
    {
      name: 'hanuman-print-agent',
      script: './index.js',
      cwd: __dirname,
      autorestart: true,
      watch: false,
      max_restarts: 50,
      restart_delay: 3000,
      env: {
        NODE_ENV: 'production'
      }
    }
  ]
};
