"use client";

import { Square, Volume2 } from "lucide-react";
import { useEffect, useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import type { Lang } from "@/lib/api";
import { useI18n } from "@/lib/i18n";

const VOICE_LANG: Record<Lang, string> = { en: "en", si: "si", ta: "ta" };
const SPEECH_LANG: Record<Lang, string> = { en: "en-GB", si: "si-LK", ta: "ta-LK" };

/** Reads the given text aloud with the browser's own speech voices (nothing leaves the device). */
export function ReadAloud({ text, lang, className }: { text: string; lang: Lang; className?: string }) {
  const { t } = useI18n();
  const [speaking, setSpeaking] = useState(false);

  useEffect(() => () => window.speechSynthesis?.cancel(), []);

  function voiceFor(l: Lang) {
    const voices = window.speechSynthesis.getVoices();
    return voices.find((v) => v.lang.toLowerCase().startsWith(VOICE_LANG[l])) ?? null;
  }

  function start() {
    if (!("speechSynthesis" in window)) {
      toast.error(t("rp.noVoice"));
      return;
    }
    const voice = voiceFor(lang);
    // English voices exist everywhere; Sinhala and Tamil depend on the device.
    if (!voice && lang !== "en") {
      toast.error(t("rp.noVoice"));
      return;
    }
    window.speechSynthesis.cancel();
    const u = new SpeechSynthesisUtterance(text);
    u.lang = voice?.lang ?? SPEECH_LANG[lang];
    if (voice) u.voice = voice;
    u.rate = 0.9;
    u.onend = () => setSpeaking(false);
    u.onerror = () => setSpeaking(false);
    window.speechSynthesis.speak(u);
    setSpeaking(true);
  }

  function stop() {
    window.speechSynthesis.cancel();
    setSpeaking(false);
  }

  return (
    <Button variant="outline" onClick={speaking ? stop : start} aria-pressed={speaking} className={className}>
      {speaking ? <Square aria-hidden /> : <Volume2 aria-hidden />}
      {speaking ? t("rp.stop") : t("rp.listen")}
    </Button>
  );
}
