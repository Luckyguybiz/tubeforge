module.exports = {
  apps: [{
    name: 'tubeforge',
    script: 'node_modules/next/dist/bin/next',
    args: 'start -p 3000',
    cwd: '/home/ubuntu/tubeforge-next',
    exec_mode: 'fork',
    instances: 1,
    max_memory_restart: '600M',
    max_restarts: 10,
    min_uptime: 10000,
    exp_backoff_restart_delay: 2000,
    env: { NODE_ENV: 'production', PORT: 3000 }
  }]
};
