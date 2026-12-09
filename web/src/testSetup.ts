import { registerMessages } from "@/shared/i18n/useI18n";
import { translations as commonMessages } from "@/shared/i18n/common";
import { translations as roomMessages } from "@/features/room/i18n";
import { translations as joinMessages } from "@/features/join/i18n";
// Translations only. A feature barrel would load its stores and components into every test file,
// and a module loaded here is bound before a test file can mock what it imports.
import { translations as adminMessages } from "@/features/admin/i18n";
import { translations as adminConnectionMessages } from "@/features/admin/users/connections/i18n";
import { translations as demoMessages } from "@/features/demo/i18n";
import { translations as sessionMessages } from "@/features/session/i18n";
import { translations as screenShareMessages } from "@/features/screenShare/i18n";
import { translations as voiceMessages } from "@/features/voice/i18n";
import { translations as chatMessages } from "@/features/room/chat/i18n";
import { translations as profileMessages } from "@/features/room/profile/i18n";
import { translations as identityMessages } from "@/features/identity/i18n";

for (const messages of [
  commonMessages,
  roomMessages,
  joinMessages,
  identityMessages,
  adminMessages,
  adminConnectionMessages,
  demoMessages,
  sessionMessages,
  screenShareMessages,
  voiceMessages,
  chatMessages,
  profileMessages,
])
  registerMessages(messages);
