# ChatMap Terms of Service & Privacy Notice

_Last updated: December 14, 2026_

ChatMap is an open-source, MIT-licensed web application (`https://github.com/mrpoundsign/ChatMap`). Each hosted or self-hosted instance is operated independently by whoever deploys and runs it. By viewing, submitting a location to, or creating a streamer map on an instance of ChatMap, you agree to these terms.

---

## 1. Voluntary Location Sharing & Privacy

- **Only share general regions you are comfortable making public.** Viewers may choose their detail level up to the streamer's configured cap (default **Country + State/Region**; optionally **County / District** or **City / Town**).
- **Never submit street addresses, apartment numbers, exact home coordinates, or anyone else's private information.**
- **Per-viewer privacy choices:** Viewers choose **Anonymous** (default — region only, website check-in only), **Private** (handles visible only to the streamer, moderators, and `!checkin` bot), or **Public** (name may appear on the community map and OBS overlays). Returning viewers receive a random browser token saved in `localStorage` so they can edit or delete their registration anytime.

## 2. Information Stored

- **Viewer submissions:** The normalized location, privacy preference, optional linked platform usernames (`Twitch`, `Kick`, `YouTube`, `TikTok`), optional auto-check-in opt-in, live stream check-ins, and a one-way salted cryptographic hash of your IP address used strictly for spam rate-limiting (never shown publicly).
- **Streamers & moderators:** When signing in with Discord OAuth (`identify` and `email` scopes), ChatMap checks that your Discord email is verified (without storing your email address) and stores your Discord user ID, username, display name, avatar URL, session cookie token, map styling settings, moderator invites, and custom domains you configure.

## 3. Moderation & Removal Rights

- Streamers and their appointed moderators have full discretion to approve, edit, reject, or permanently delete any submission on their channel's map at any time.
- To request removal of a submission from a specific streamer's map, contact that streamer or their channel moderators directly.

## 4. Acceptable Use

You agree not to:
- Submit doxxing material, another person's personal information, hateful or harassing handles, or spam;
- Attempt to bypass rate limits, authentication, or access another streamer's dashboard without authorization.

## 5. Third-Party Services

Depending on how an instance is configured, ChatMap may interact with:
- **Discord** (OAuth2 sign-in for streamers and moderators);
- **OpenStreetMap / Photon / Nominatim** (public geocoding lookups for place coordinates);
- **Cloudflare** (hosting, D1 storage, and optional Custom Hostname SSL provisioning).

Use of those services is also subject to their respective terms and privacy policies.

## 6. Warranty Disclaimer & Limitation of Liability

ChatMap is open-source software provided **"AS IS"**, without warranty of any kind, express or implied, consistent with the [MIT License](LICENSE). To the maximum extent permitted by law, the ChatMap authors and instance operators are not liable for any damages arising from use of the software, user-submitted content, or third-party outages.

## 7. Documentation & Issues

- **Documentation:** https://github.com/mrpoundsign/ChatMap#readme
- **Bug Reports & Feature Requests:** https://github.com/mrpoundsign/ChatMap/issues
