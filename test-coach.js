const db = require('./src/db/index.js');
const stu = db.prepare("SELECT login_id, initial_password, name FROM users WHERE role = 'student' LIMIT 1").get();

(async () => {
  console.log('student:', stu.name, '| login:', stu.login_id, '| pw:', stu.initial_password);
  const login = await fetch('http://localhost:3000/api/auth/login', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ userId: stu.login_id, password: stu.initial_password }),
  }).then(r => r.json());
  console.log('login:', login.status ?? 'failed');

  const coach = await fetch('http://localhost:3000/api/ai/coach', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + login.token },
    body: JSON.stringify({ message: 'hello, what should I study?' }),
  }).then(r => r.json());
  console.log('coach:', JSON.stringify(coach).slice(0, 200));
})();
