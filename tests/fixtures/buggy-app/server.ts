import express from 'express';
import type { Request, Response } from 'express';
import * as path from 'path';

const app = express();

app.use(express.json());
app.use(express.urlencoded({ extended: true }));

// Serve static files from current directory
app.use(express.static(path.join(__dirname)));

// GET / — homepage with nav links
app.get('/', (req: Request, res: Response) => {
  res.send(`<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8">
  <title>Buggy App - Home</title>
  <style>
    body { font-family: sans-serif; max-width: 800px; margin: 40px auto; padding: 0 20px; }
    nav a { margin-right: 15px; }
    .warning { color: red; }
  </style>
</head>
<body>
  <h1>Buggy Test App</h1>
  <nav>
    <a href="/" data-testid="nav-home">Home</a>
    <a href="/form" data-testid="nav-form">Form</a>
    <a href="/broken-link" data-testid="nav-broken">Broken Link</a>
    <a href="/slow-page" data-testid="nav-slow">Slow Page</a>
    <a href="/login" data-testid="nav-login">Login</a>
    <a href="/spa" data-testid="nav-spa">SPA</a>
  </nav>
  <main>
    <h2>Welcome to the Buggy App</h2>
    <p>This app has intentional bugs for testing BugBot.</p>
    <p class="warning">⚠️ This app is intentionally broken in several ways!</p>
  </main>
</body>
</html>`);
});

// GET /form — form with intentional broken submit
app.get('/form', (req: Request, res: Response) => {
  res.send(`<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8">
  <title>Buggy App - Form</title>
  <style>
    body { font-family: sans-serif; max-width: 800px; margin: 40px auto; padding: 0 20px; }
    .error { color: red; background: #fee; padding: 10px; margin: 10px 0; }
    input, button { display: block; margin: 10px 0; padding: 8px 12px; }
    label { display: block; margin-top: 15px; font-weight: bold; }
  </style>
</head>
<body>
  <h1>Contact Form</h1>
  <p><a href="/">← Back</a></p>

  <!-- BUG: Form is missing required field validation -->
  <!-- BUG: POST /api/submit always returns 500 -->
  <form id="contact-form" method="POST" action="/api/submit">
    <label for="name">Name</label>
    <input type="text" id="name" name="name" placeholder="Your name" data-testid="input-name">

    <label for="email">Email</label>
    <input type="email" id="email" name="email" placeholder="your@email.com" data-testid="input-email">

    <label for="message">Message</label>
    <textarea id="message" name="message" rows="4" placeholder="Your message" data-testid="input-message"></textarea>

    <!-- BUG: Submit button has no type="submit" — won't submit on some browsers -->
    <button data-testid="btn-submit">Send Message</button>
  </form>

  <div id="result"></div>

  <script>
    document.getElementById('contact-form').addEventListener('submit', async (e) => {
      e.preventDefault();
      const formData = new FormData(e.target);

      try {
        const response = await fetch('/api/submit', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(Object.fromEntries(formData))
        });

        const data = await response.json();
        if (!response.ok) {
          document.getElementById('result').innerHTML = '<div class="error">Error: ' + data.error + '</div>';
        }
      } catch (err) {
        console.error('Form submission failed:', err);
      }
    });
  </script>
</body>
</html>`);
});

// GET /broken-link — page with a dead link
app.get('/broken-link', (req: Request, res: Response) => {
  res.send(`<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8">
  <title>Buggy App - Broken Links</title>
  <style>
    body { font-family: sans-serif; max-width: 800px; margin: 40px auto; padding: 0 20px; }
  </style>
</head>
<body>
  <h1>Broken Links Page</h1>
  <p><a href="/">← Back</a></p>

  <!-- BUG: These links go nowhere -->
  <ul>
    <li><a href="/this-does-not-exist" data-testid="dead-link-1">This page doesn't exist</a></li>
    <li><a href="/also-missing" data-testid="dead-link-2">Also missing</a></li>
    <li><a href="https://example.com/404-guaranteed">External dead link</a></li>
  </ul>

  <!-- BUG: Image with broken src -->
  <img src="/images/nonexistent.jpg" alt="Broken image" width="200" height="150">

  <!-- BUG: Script that throws an error -->
  <script>
    // This will throw a console error
    undeclaredVariable.property = 'value';
  </script>
</body>
</html>`);
});

// GET /slow-page — adds 3s artificial delay
app.get('/slow-page', async (req: Request, res: Response) => {
  await new Promise(resolve => setTimeout(resolve, 3000));

  res.send(`<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8">
  <title>Buggy App - Slow Page</title>
  <style>
    body { font-family: sans-serif; max-width: 800px; margin: 40px auto; padding: 0 20px; }
    .slow-badge { background: orange; color: white; padding: 5px 10px; border-radius: 4px; }
  </style>
</head>
<body>
  <h1>Slow Page <span class="slow-badge">3s delay</span></h1>
  <p><a href="/">← Back</a></p>
  <p>This page intentionally took 3 seconds to load — a performance bug.</p>
  <p>Real users would abandon this page.</p>
</body>
</html>`);
});

// GET /login — login page
app.get('/login', (req: Request, res: Response) => {
  res.send(`<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8">
  <title>Buggy App - Login</title>
  <style>
    body { font-family: sans-serif; max-width: 400px; margin: 80px auto; padding: 0 20px; }
    input, button { display: block; width: 100%; margin: 10px 0; padding: 10px; box-sizing: border-box; }
    .hint { font-size: 12px; color: #666; }
  </style>
</head>
<body>
  <h1>Login</h1>

  <!-- BUG: Password field has autocomplete="off" which is bad UX -->
  <!-- BUG: No CSRF protection -->
  <form action="/auth" method="POST">
    <label>Username</label>
    <input type="text" name="username" placeholder="Username" data-testid="input-username" autocomplete="off">

    <label>Password</label>
    <input type="password" name="password" placeholder="Password" data-testid="input-password" autocomplete="off">

    <button type="submit" data-testid="btn-login">Login</button>

    <p class="hint">Hint: username=admin, password=admin123</p>
  </form>
</body>
</html>`);
});

// POST /auth — process login
app.post('/auth', (req: Request, res: Response) => {
  const { username, password } = req.body;

  if (username === 'admin' && password === 'admin123') {
    res.setHeader('Set-Cookie', 'token=valid; Path=/; HttpOnly');
    res.redirect('/dashboard');
  } else {
    // BUG: Generic error message, no specific feedback
    res.status(401).send(`<!DOCTYPE html>
<html><body>
  <h1>Login Failed</h1>
  <p>Invalid credentials.</p>
  <a href="/login">Try again</a>
</body></html>`);
  }
});

// GET /dashboard — protected page
app.get('/dashboard', (req: Request, res: Response) => {
  const cookies = req.headers.cookie || '';
  const hasToken = cookies.includes('token=valid');

  if (!hasToken) {
    res.redirect('/login');
    return;
  }

  res.send(`<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8">
  <title>Buggy App - Dashboard</title>
  <style>
    body { font-family: sans-serif; max-width: 800px; margin: 40px auto; padding: 0 20px; }
    .stats { display: grid; grid-template-columns: repeat(3, 1fr); gap: 20px; margin: 20px 0; }
    .stat { background: #f5f5f5; padding: 20px; border-radius: 8px; }
    .stat-value { font-size: 32px; font-weight: bold; color: #333; }
  </style>
</head>
<body>
  <h1>Dashboard</h1>
  <p><a href="/">← Home</a> | <a href="/logout">Logout</a></p>

  <div class="stats">
    <div class="stat">
      <div class="stat-value">42</div>
      <div>Total Users</div>
    </div>
    <div class="stat">
      <!-- BUG: NaN displayed as stat value -->
      <div class="stat-value">NaN</div>
      <div>Revenue</div>
    </div>
    <div class="stat">
      <div class="stat-value">undefined</div>
      <div>Pending Tasks</div>
    </div>
  </div>

  <h2>Recent Activity</h2>
  <!-- BUG: Empty table with no empty state message -->
  <table>
    <thead>
      <tr><th>Date</th><th>Action</th><th>User</th></tr>
    </thead>
    <tbody>
      <!-- No rows — should show "No recent activity" instead -->
    </tbody>
  </table>
</body>
</html>`);
});

// GET /spa — single page with JS tab switching
app.get('/spa', (req: Request, res: Response) => {
  res.send(`<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8">
  <title>Buggy App - SPA</title>
  <style>
    body { font-family: sans-serif; max-width: 800px; margin: 40px auto; padding: 0 20px; }
    .tabs { display: flex; gap: 5px; margin: 20px 0; }
    .tab { padding: 10px 20px; cursor: pointer; border: 1px solid #ccc; background: #f5f5f5; }
    .tab.active { background: #333; color: white; }
    .panel { display: none; padding: 20px; border: 1px solid #ccc; }
    .panel.active { display: block; }
  </style>
</head>
<body>
  <h1>Single Page App</h1>
  <p><a href="/">← Back</a></p>

  <div class="tabs">
    <button class="tab active" onclick="showTab('tab1')" data-testid="tab-overview">Overview</button>
    <button class="tab" onclick="showTab('tab2')" data-testid="tab-settings">Settings</button>
    <!-- BUG: Tab 3 onclick calls wrong function -->
    <button class="tab" onclick="showTab('tab3')" data-testid="tab-reports">Reports</button>
  </div>

  <div id="tab1" class="panel active">
    <h2>Overview</h2>
    <p>Overview content here.</p>
  </div>

  <div id="tab2" class="panel">
    <h2>Settings</h2>
    <!-- BUG: Settings form fields have no labels (accessibility issue) -->
    <input type="text" placeholder="Setting 1" data-testid="setting-1">
    <input type="text" placeholder="Setting 2" data-testid="setting-2">
    <button data-testid="btn-save-settings">Save Settings</button>
  </div>

  <div id="tab3" class="panel">
    <h2>Reports</h2>
    <p>No reports available.</p>
    <!-- BUG: Download button has no href -->
    <button data-testid="btn-download-report">Download Report</button>
  </div>

  <script>
    function showTab(tabId) {
      document.querySelectorAll('.tab').forEach(t => t.classList.remove('active'));
      document.querySelectorAll('.panel').forEach(p => p.classList.remove('active'));
      document.getElementById(tabId).classList.add('active');
      event.target.classList.add('active');
    }
  </script>
</body>
</html>`);
});

// POST /api/submit → always returns 500
app.post('/api/submit', (req: Request, res: Response) => {
  res.status(500).json({ error: 'Database connection failed' });
});

// 404 handler
app.use((req: Request, res: Response) => {
  res.status(404).send(`<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8">
  <title>404 - Not Found</title>
</head>
<body>
  <h1>404 - Page Not Found</h1>
  <p>The page <code>${req.path}</code> does not exist.</p>
  <a href="/">Go home</a>
</body>
</html>`);
});

const PORT = 3737;

export function startServer() {
  return app.listen(PORT, () => {
    console.log(`Buggy test app running at http://localhost:${PORT}`);
  });
}

// Run if called directly
if (require.main === module) {
  startServer();
}
