# NextSure GitHub + Vercel + Netlify Deploy Guide

## 1) GitHub Upload

Do not upload `.env`, `node_modules`, or `uploads`.

```bash
git init
git add .
git commit -m "NextSure hosting ready"
git branch -M main
git remote add origin https://github.com/YOUR_USERNAME/YOUR_REPO.git
git push -u origin main
```

## 2) Vercel Deploy

Recommended for full preview because this project is Express + MongoDB.

Vercel settings:

- Framework Preset: Other
- Build Command: leave empty or `npm run vercel-build`
- Output Directory: leave empty
- Install Command: `npm install`

Environment Variables in Vercel:

```env
MONGO_URI=your_mongodb_atlas_connection_string
DB_NAME=nextsure
JWT_SECRET=make_a_long_random_secret
CLIENT_URL=https://your-project.vercel.app
DEFAULT_ADMIN_EMAIL=nextsure.xyz@gmail.com
DEFAULT_ADMIN_PASSWORD=admin123456
MAIL_SERVICE=gmail
MAIL_USER=nextsure.xyz@gmail.com
MAIL_PASS=your_gmail_app_password
```

After deploying, open:

```text
https://your-project.vercel.app
https://your-project.vercel.app/login.html
https://your-project.vercel.app/dashboard.html
```

## 3) Netlify Deploy

This project includes `netlify.toml` and `netlify/functions/server.js`.

Netlify settings:

- Build command: `npm install`
- Publish directory: `public`
- Functions directory: `netlify/functions`

Environment Variables in Netlify:

```env
MONGO_URI=your_mongodb_atlas_connection_string
DB_NAME=nextsure
JWT_SECRET=make_a_long_random_secret
CLIENT_URL=https://your-site.netlify.app
DEFAULT_ADMIN_EMAIL=nextsure.xyz@gmail.com
DEFAULT_ADMIN_PASSWORD=admin123456
MAIL_SERVICE=gmail
MAIL_USER=nextsure.xyz@gmail.com
MAIL_PASS=your_gmail_app_password
```

## Important note about PDF/file upload

Vercel and Netlify run API code as serverless functions. The local `uploads/` folder is not reliable persistent storage there. For production policy PDF uploads, use cPanel Node.js hosting, Render/Railway VPS-style hosting, or connect cloud storage such as Cloudinary/S3.

## Local run

```bash
npm install
npm start
```

Open:

```text
http://localhost:5000
http://localhost:5000/login.html
http://localhost:5000/dashboard.html
```
