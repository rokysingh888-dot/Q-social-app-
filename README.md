# Q — Social app starter

A dark, Instagram-inspired React + Vite starter for **Q**. It includes a responsive feed, stories-style row, post creation (image URL in this starter), likes, comments UI, search, navigation, and Supabase authentication/data wiring.

## Run locally
1. Install Node.js 20+.
2. In this folder run `npm install`.
3. Copy `.env.example` to `.env` and fill in your Supabase Project URL and anon/public key.
4. In Supabase SQL Editor, run `supabase/schema.sql`.
5. Run `npm run dev` and open the local URL printed by Vite.

Without Supabase environment variables, the app opens in demo mode with sample posts. Demo mode is for preview only; it does not save data across devices.

## Publish with GitHub
1. Create a new **public or private** GitHub repository named `q-social-app`.
2. Upload the contents of this folder (not the outer ZIP) to the repository.
3. In GitHub, open **Settings → Secrets and variables → Actions** if deploying with Actions, or connect the repo to Vercel/Netlify.
4. For Vercel: import the repository, set `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY` as environment variables, then deploy.
5. Never put a Supabase service-role key in frontend code. The anon key is intended for browser use when Row Level Security is configured.

## Current build status
This is a working starter/prototype, not a finished production Instagram clone. Authentication and feed reads/post creation are wired to Supabase. The UI for reels, stories, full profile editing, follow actions, persistent comments, real-time chat, notifications, moderation, and video uploads still needs implementation and testing before public launch.

## Suggested next milestones
- Add Supabase Storage upload flow for photos/videos.
- Implement profile creation on signup and profile editing.
- Persist comments, likes counts, follows, and notifications.
- Build real-time direct messages with Supabase Realtime.
- Add video/Reels playback, pagination, reporting/blocking, rate limits, and moderation.
- Add automated tests, privacy policy, terms, and security review before launch.
