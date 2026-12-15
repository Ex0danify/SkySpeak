# 0002 The web does not validate frames at runtime

Status: accepted

The browser and the gateway talk over one WebSocket. `src/protocol` declares every frame and command once, and both sides compile it as `@protocol`. A runtime check on every incoming frame in the web app would mostly repeat what the types already say, and the gateway that sends the frames is the same build as the web app.

So the web trusts the types. It only clamps data that starts at a TeamSpeak server, such as names, texts, avatars and list sizes, because we don't control that data.

The gateway and the web app ship together, so there is no code for older gateways or web apps. The one case where they can differ is a page cached from an older build. `PROTOCOL_VERSION` handles it. Any change to the protocol changes the version and open browsers reload.

A frame the web doesn't handle, or a command the gateway doesn't check, is a compile error. The price is that changing `src/protocol` is a bigger step than it looks, since it reloads every open browser. A gateway that sends something the types don't allow would not be noticed by the web.
