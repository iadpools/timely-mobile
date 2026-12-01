# Timely Mobile

A Tampermonkey script that turns Timely's desktop Day view into a phone-friendly timeline: full-screen day view, big day and date controls, project names on logged blocks, and a slide-out timesheet list.

## Install

Open this link in Firefox with Tampermonkey installed, then tap Install:

https://raw.githubusercontent.com/iadpools/timely-mobile/main/timely-mobile.user.js

## How updates work

- `timely-mobile.user.js` is a small loader installed in Tampermonkey. It rarely changes.
- `timely-mobile.core.js` holds the features. The loader downloads it from this repo and keeps a copy.
- New versions download in the background when Timely opens. The ↻ button on the bar checks right away and applies the update inside Timely.
