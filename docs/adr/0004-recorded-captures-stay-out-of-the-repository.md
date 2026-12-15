# 0004 Recorded TeamSpeak sessions stay out of the repository

Status: accepted

Some tests of `src/lib/teamspeak/` compare our code with traffic recorded from real TS3 and TS6 servers, meaning packets, keys, plaintext and handshake values. The first recordings came from native client sessions. Nobody has them any more and no script had made them.

A recording holds packet keys and decrypted traffic. The TS6 server's terms forbid reverse engineering and sharing TeamSpeak's intellectual property without written permission. The TS3 server license has no such clause. We read the terms ourselves and are not lawyers, and we did not read the terms of the native client.

So the recordings are not committed. `npm run capture` records them from a disposable TS6 and TS3 server using our own library, saves the licenses and starts nothing until the person running it has typed `accept` for each. The files go to the ignored `captures/` folder and the tests read them from there.

Without recordings the capture tests skip. `npm test` says how many, and CI shows a warning since it has no recordings. The coverage floor for the library is measured without them, because they only add about 0.1 point of lines. What a native client does, such as the voice layout or the order of key switches, is not covered by the recorder.

A TS6 beta image stops starting about two months after its release, so a new release can make recording fail until our client catches up.
