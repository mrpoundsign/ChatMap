# ChatMap Terms of Service & Privacy Notice

_Last updated: December 14, 2026_

ChatMap is an open-source, MIT-licensed web application (`https://github.com/mrpoundsign/ChatMap`). Each hosted or self-hosted instance is operated independently by whoever deploys and runs it. By viewing, submitting a location to, or creating a streamer map on an instance of ChatMap, you agree to these terms.

---

## 1. Voluntary Location Sharing & Privacy

- **Only share general regions you are comfortable making public.** Viewers may choose their detail level (**City / Town**, **County / District**, **State / Region**, or **Country Only**).
- **Never submit street addresses, apartment numbers, exact home coordinates, or anyone else's private information.**
- Submissions may be displayed on live broadcasts, OBS overlays, and public community maps unless the streamer enables **Public Privacy Mode** (which hides viewer names publicly while still showing viewer names to the streamer and their moderators).

## 2. Information Stored

- **Viewer submissions:** The normalized location (`city`, `county/district`, `state/region`, `country`, coordinates), your optional name/handle, optional streaming platform (`Twitch`, `YouTube`, `TikTok`, `Kick`, or `Other`), submission timestamp, and a one-way salted cryptographic hash of your IP address used strictly for spam rate-limiting (never shown publicly).
- **Streamers & moderators:** When signing in with Twitch, YouTube (Google), TikTok, or Kick OAuth, ChatMap stores your platform user ID, handle, display name, avatar URL, session cookie token, map styling settings, and any moderator handles or custom domains you configure.

## 3. Moderation & Removal Rights

- Streamers and their appointed moderators have full discretion to approve, edit, reject, or permanently delete any submission on their channel's map at any time.
- To request removal of a submission from a specific streamer's map, contact that streamer or their channel moderators directly.

## 4. Acceptable Use

You agree not to:
- Submit doxxing material, another person's personal information, hateful or harassing handles, or spam;
- Attempt to bypass rate limits, authentication, or access another streamer's dashboard without authorization.

## 5. Third-Party Services

Depending on how an instance is configured, ChatMap may interact with:
- **Twitch, YouTube (Google), TikTok, and Kick** (OAuth sign-in for streamers and moderators);
- **OpenStreetMap / Photon / Nominatim** (public geocoding lookups for place coordinates);
- **Cloudflare** (hosting, D1 storage, and optional Custom Hostname SSL provisioning).

Use of those services is also subject to their respective terms and privacy policies.

## 6. Warranty Disclaimer & Limitation of Liability

ChatMap is open-source software provided **"AS IS"**, without warranty of any kind, express or implied, consistent with the [MIT License](LICENSE). To the maximum extent permitted by law, the ChatMap authors and instance operators are not liable for any damages arising from use of the software, user-submitted content, or third-party outages.

## 7. Documentation & Issues

- **Documentation:** https://github.com/mrpoundsign/ChatMap#readme
- **Bug Reports & Feature Requests:** https://github.com/mrpoundsign/ChatMap/issues
