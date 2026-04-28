// Digionetech Cold Email Worker
// Install: npm install nodemailer node-fetch dotenv
// Run:     node worker.js
require('dotenv').config();
const nodemailer = require('nodemailer');
const fetch = (...a) => import('node-fetch').then(({default: f}) => f(...a));

const TOKEN = process.env.WORKER_TOKEN || '9cc7571d69a0427c9f31c48a0a6f497dae9ebd41a2d34b2eae207dea3a1cafab';
const API   = process.env.API_BASE || 'https://d1254798-d312-40c5-b317-da0a9da766f8.lovableproject.com';
const POLL  = Number(process.env.POLL_INTERVAL_MS || 15000);

const transporters = new Map();
function getTransport(email, pass) {
  const key = email + ':' + pass.length;
  if (!transporters.has(key)) {
    transporters.set(key, nodemailer.createTransport({
      service: 'gmail',
      auth: { user: email, pass },
    }));
  }
  return transporters.get(key);
}

async function tick() {
  try {
    const res = await fetch(API + '/api/public/worker/claim', {
      method: 'POST',
      headers: { 'Authorization': 'Bearer ' + TOKEN, 'Content-Type': 'application/json' },
      body: JSON.stringify({ batch: 10 }),
    });
    if (!res.ok) { console.error('claim failed', res.status, await res.text()); return; }
    const { jobs } = await res.json();
    if (!jobs.length) { return; }
    console.log('claimed', jobs.length, 'jobs');

    const results = [];
    for (const job of jobs) {
      await new Promise(r => setTimeout(r, 1000 + Math.random()*7000));
      try {
        const t = getTransport(job.smtp_email, job.smtp_password);
        await t.sendMail({
          from: job.smtp_display_name ? `"${job.smtp_display_name}" <${job.smtp_email}>` : job.smtp_email,
          to: job.to_email,
          subject: job.subject,
          text: job.body,
        });
        console.log('sent', job.to_email);
        results.push({ id: job.id, success: true });
      } catch (e) {
        console.error('fail', job.to_email, e.message);
        results.push({ id: job.id, success: false, error: String(e.message || e) });
      }
    }

    await fetch(API + '/api/public/worker/report', {
      method: 'POST',
      headers: { 'Authorization': 'Bearer ' + TOKEN, 'Content-Type': 'application/json' },
      body: JSON.stringify({ results }),
    });
  } catch (e) {
    console.error('tick error', e);
  }
}

console.log('Worker started, polling every', POLL, 'ms');
setInterval(tick, POLL);
tick();
