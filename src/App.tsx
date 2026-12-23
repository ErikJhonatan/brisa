import { useEffect, useRef, useState } from "react";
import {
  Accordion,
  AccordionItem,
  Button,
  Card,
  CardBody,
  Chip,
  Drawer,
  DrawerBody,
  DrawerContent,
  DrawerHeader,
  Input,
  Link,
  Progress,
  Slider,
  Switch,
} from "@heroui/react";
import { animate, createScope, stagger } from "animejs";
import NumberFlow from "@number-flow/react";
import {
  ArrowLeft,
  ArrowRight,
  Check,
  ChevronRight,
  Clock3,
  Flower2,
  Heart,
  Home,
  Leaf,
  Moon,
  Pause,
  Play,
  RotateCcw,
  Settings2,
  Square,
  Sun,
  Vibrate,
  Wind,
  X,
} from "lucide-react";
import Mascot from "./Mascot";
import {
  phaseAt,
  practices,
  isBreathing,
  withoutHolds,
  type Practice,
} from "./breathing";
import AudioPanel from "./AudioPanel";
import { SoundEngine, tracks, type AudioSettings } from "./audio";
import {
  loadSettings,
  defaults,
  localDate,
  weekDates,
  calendarFile,
  downloadFile,
  clearLegacyVoiceData,
  type Settings,
} from "./storage";
import { voiceGuides, narrator } from "./voices";
import { Music2, Star, Download, Trash2, BookOpen, Bell } from "lucide-react";

type Page = "home" | "practices" | "session";
type Entry = {
  date: string;
  name: string;
  minutes: number;
  before?: number;
  after?: number;
  feeling?: string;
};
const icons = { sun: Sun, square: Square, moon: Moon, leaf: Leaf };
function readHistory(): Entry[] {
  try {
    const value = JSON.parse(localStorage.getItem("brisa-history") || "[]");
    return Array.isArray(value)
      ? value.filter(
          (v) =>
            typeof v.date === "string" &&
            typeof v.name === "string" &&
            typeof v.minutes === "number",
        )
      : [];
  } catch {
    return [];
  }
}
function vibrate(pattern: number | number[]) {
  try {
    return navigator.vibrate?.(pattern) ?? false;
  } catch {
    return false;
  }
}

export default function App() {
  const [page, setPage] = useState<Page>("home");
  const [selected, setSelected] = useState(practices[0]);
  const [drawer, setDrawer] = useState<
    "practice" | "settings" | "space" | "science" | null
  >(null);
  const [minutes, setMinutes] = useState(1);
  const [settings, setSettings] = useState<Settings>(loadSettings);
  const haptics = settings.haptics;
  const reduced = settings.reduced;
  useEffect(() => {
    document.documentElement.classList.toggle("dark", settings.dark);
    document.documentElement.classList.toggle("light", !settings.dark);
    document.documentElement.style.colorScheme = settings.dark
      ? "dark"
      : "light";
    document
      .querySelector('meta[name="theme-color"]')
      ?.setAttribute("content", settings.dark ? "#211925" : "#FFF8F3");
  }, [settings.dark]);
  const setHaptics = (haptics: boolean) =>
    setSettings((s) => ({ ...s, haptics }));
  const setReduced = (reduced: boolean) =>
    setSettings((s) => ({ ...s, reduced }));
  const [before, setBefore] = useState<number | undefined>();
  const [after, setAfter] = useState<number | undefined>();
  const [noHolds, setNoHolds] = useState(false);
  const [preview, setPreview] = useState(false);
  const [audioError, setAudioError] = useState("");
  const [hapticStatus, setHapticStatus] = useState("");
  const [narrating, setNarrating] = useState(false);
  const [introPaused, setIntroPaused] = useState(false);
  const [scriptTexts, setScriptTexts] = useState<Record<string, string>>({});
  const [deleteConfirm, setDeleteConfirm] = useState(false);
  const [reminderDue, setReminderDue] = useState(false);
  const [planDay, setPlanDay] = useState(() => (new Date().getDay() + 6) % 7);
  const [downloadStatus, setDownloadStatus] = useState("");
  const [downloading, setDownloading] = useState(false);
  const [systemReduced, setSystemReduced] = useState(false);
  const [filter, setFilter] = useState("Todas");
  const [mood, setMood] = useState<string | null>(null);
  const [running, setRunning] = useState(false);
  const [elapsed, setElapsed] = useState(0);
  const [complete, setComplete] = useState(false);
  const [history, setHistory] = useState<Entry[]>(readHistory);
  const [storageNote, setStorageNote] = useState("");
  const root = useRef<HTMLDivElement>(null);
  const orb = useRef<HTMLDivElement>(null);
  const elapsedRef = useRef(0);
  const finished = useRef(false);
  const engine = useRef<SoundEngine | null>(null);
  const voicePlayer = useRef<HTMLAudioElement | null>(null);
  const sessionDate = useRef("");
  const hasHaptics = typeof navigator.vibrate === "function";
  const quiet = reduced || systemReduced;
  const total = minutes * 60;
  const sessionPractice = noHolds ? withoutHolds(selected) : selected;
  const phase = phaseAt(
    sessionPractice,
    elapsed *
      (isBreathing(selected)
        ? 1
        : selected.phases.reduce((sum, p) => sum + p.seconds, 0) / total),
  );
  const phaseDuration = isBreathing(selected)
    ? phase.remaining
    : (phase.remaining * total) /
      selected.phases.reduce((sum, p) => sum + p.seconds, 0);
  const remaining = Math.max(0, total - elapsed);
  const guide = voiceGuides[selected.id];
  useEffect(() => {
    let active = true;
    void fetch("/voices/scripts.json")
      .then((r) => {
        if (!r.ok) throw new Error("Guiones no disponibles");
        return r.json();
      })
      .then((data) => {
        if (active)
          setScriptTexts(
            Object.fromEntries(
              data.scripts.map((s: { id: string; text: string }) => [
                s.id,
                s.text,
              ]),
            ),
          );
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, []);
  useEffect(() => {
    if (narrating && !settings.voice) skipIntro();
  }, [settings.voice, narrating]);

  useEffect(() => {
    try {
      localStorage.setItem("brisa-history", JSON.stringify(history));
    } catch {
      setStorageNote("Tu navegador no permite guardar el historial.");
    }
  }, [history]);
  useEffect(() => {
    if (complete && sessionDate.current)
      setHistory((previous) =>
        previous.map((entry) =>
          entry.date === sessionDate.current
            ? { ...entry, after, feeling: mood ?? undefined }
            : entry,
        ),
      );
  }, [complete, after, mood]);

  useEffect(() => {
    const sound = new SoundEngine();
    sound.onError = setAudioError;
    engine.current = sound;
    return () => {
      void sound.dispose();
      voicePlayer.current?.pause();
    };
  }, []);
  useEffect(() => {
    try {
      localStorage.setItem("brisa-settings", JSON.stringify(settings));
    } catch {
      setStorageNote("Los ajustes no se pudieron guardar en este navegador.");
    }
  }, [settings]);
  useEffect(() => {
    engine.current?.configure(settings.audio);
    if (running || preview) engine.current?.start(settings.audio);
  }, [settings.audio, running, preview]);
  useEffect(() => {
    if (!running && !preview) engine.current?.stop();
    if (!running && !narrating) voicePlayer.current?.pause();
  }, [running, preview, narrating]);
  useEffect(() => {
    if (drawer === null) {
      setPreview(false);
      setDeleteConfirm(false);
    }
  }, [drawer]);
  useEffect(() => {
    voicePlayer.current?.pause();
    voicePlayer.current = null;
    if (guide?.available) {
      const audio = new Audio(guide.file);
      // Start the request on play, after the offline worker has taken control.
      // An early partial metadata request can be interrupted by worker activation.
      audio.preload = "none";
      audio.volume = settings.voiceVolume;
      voicePlayer.current = audio;
    }
    return () => {
      voicePlayer.current?.pause();
    };
  }, [selected.id]);
  useEffect(() => {
    if (voicePlayer.current) voicePlayer.current.volume = settings.voiceVolume;
  }, [settings.voiceVolume]);
  useEffect(() => {
    const check = () => {
      const now = new Date();
      const time = `${String(now.getHours()).padStart(2, "0")}:${String(now.getMinutes()).padStart(2, "0")}`;
      try {
        if (
          settings.reminderEnabled &&
          time >= settings.reminder &&
          localStorage.getItem("brisa-reminder-day") !== localDate(now)
        ) {
          setReminderDue(true);
          localStorage.setItem("brisa-reminder-day", localDate(now));
        }
      } catch {
        /* Reminder remains optional. */
      }
    };
    check();
    const timer = setInterval(check, 30000);
    return () => clearInterval(timer);
  }, [settings.reminder, settings.reminderEnabled]);

  useEffect(() => {
    const query = matchMedia("(prefers-reduced-motion: reduce)");
    const update = () => setSystemReduced(query.matches);
    update();
    query.addEventListener("change", update);
    return () => query.removeEventListener("change", update);
  }, []);

  useEffect(() => {
    if (quiet) return;
    const scope = createScope({ root }).add(() => {
      animate(".hero-card, .session-title", {
        opacity: [0.65, 1],
        translateY: [8, 0],
        duration: 500,
        ease: "outExpo",
      });
    });
    return () => scope.revert();
  }, [page, quiet]);

  useEffect(() => {
    if (page !== "practices" || quiet) return;
    const scope = createScope({ root }).add(() => {
      animate(".practice-card", {
        translateX: [8, 0],
        opacity: [0.7, 1],
        delay: stagger(35),
        duration: 300,
        ease: "outExpo",
      });
    });
    return () => scope.revert();
  }, [filter, page, quiet]);

  useEffect(() => {
    if (!running) return;
    const start = performance.now() - elapsedRef.current * 1000;
    const tick = setInterval(() => {
      const next = Math.min(
        total,
        Math.floor((performance.now() - start) / 1000),
      );
      elapsedRef.current = next;
      setElapsed(next);
      if (next >= total && !finished.current) {
        finished.current = true;
        setRunning(false);
        setComplete(true);
        vibrate(0);
        const entry = {
          date: sessionDate.current,
          name: selected.name,
          minutes,
          before,
        };
        setHistory((previous) => [entry, ...previous].slice(0, 500));
      }
    }, 100);
    return () => clearInterval(tick);
  }, [running, total, selected, minutes, before]);

  useEffect(() => {
    const hide = () => {
      if (document.hidden) {
        setRunning(false);
        setPreview(false);
        engine.current?.stop();
        voicePlayer.current?.pause();
        if (voicePlayer.current && !voicePlayer.current.ended)
          setIntroPaused(true);
        vibrate(0);
      }
    };
    document.addEventListener("visibilitychange", hide);
    return () => document.removeEventListener("visibilitychange", hide);
  }, []);

  useEffect(() => {
    if (!running || complete || page !== "session") {
      return;
    }
    if (haptics) vibrate(phase.haptic);
    engine.current?.breath(phase.label, phaseDuration);
    const animation =
      !quiet && orb.current
        ? animate(orb.current, {
            scale: phase.scale,
            duration: phaseDuration * 1000,
            ease: "inOutSine",
          })
        : null;
    return () => {
      animation?.pause();
      engine.current?.stopBreath();
      vibrate(0);
    };
    // Recreate only at phase boundaries; restarting each tick would break pacing.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [
    running,
    phase.index,
    haptics,
    quiet,
    complete,
    page,
    settings.audio.breath,
    settings.audio.breathVolume,
  ]);

  function go(next: Page) {
    setPage(next);
    window.scrollTo({ top: 0, behavior: "instant" });
  }
  function choose(practice: Practice) {
    if (page === "session") {
      voicePlayer.current?.pause();
      if (voicePlayer.current) {
        voicePlayer.current.onended = null;
        voicePlayer.current.onerror = null;
      }
      setNarrating(false);
      setIntroPaused(false);
      setRunning(false);
      elapsedRef.current = 0;
      setElapsed(0);
      setComplete(false);
    }
    setSelected(practice);
    setMinutes(practice.minutes);
    setBefore(undefined);
    setNoHolds(false);
    setDrawer("practice");
  }
  async function unlockAudio() {
    try {
      await engine.current?.unlock();
      setAudioError("");
    } catch {
      setAudioError(
        "El audio no está disponible en este navegador. La guía visual sigue funcionando.",
      );
    }
  }
  async function start() {
    await unlockAudio();
    setPreview(false);
    sessionDate.current = new Date().toISOString();
    if (voicePlayer.current) voicePlayer.current.currentTime = 0;
    setDrawer(null);
    setElapsed(0);
    elapsedRef.current = 0;
    finished.current = false;
    setComplete(false);
    setMood(null);
    setAfter(undefined);
    setRunning(false);
    go("session");
    if (settings.voice && guide?.available && voicePlayer.current) {
      const player = voicePlayer.current;
      setNarrating(true);
      setIntroPaused(false);
      player.onended = () => {
        setNarrating(false);
        setRunning(!document.hidden);
      };
      player.onerror = () => {
        setNarrating(false);
        setRunning(!document.hidden);
        setAudioError(
          "No se pudo cargar la narración de ElevenLabs. Puedes seguir con la guía visual.",
        );
      };
      try {
        await player.play();
      } catch {
        setNarrating(false);
        setRunning(true);
        setAudioError(
          "No se pudo reproducir la voz. Puedes continuar con la guía visual.",
        );
      }
    } else {
      setNarrating(false);
      setRunning(true);
    }
  }
  function leave() {
    setRunning(false);
    setPreview(false);
    engine.current?.stop();
    voicePlayer.current?.pause();
    if (voicePlayer.current) {
      voicePlayer.current.onended = null;
      voicePlayer.current.onerror = null;
    }
    setNarrating(false);
    setIntroPaused(false);
    vibrate(0);
    go("home");
  }
  async function togglePreview() {
    if (preview) {
      setPreview(false);
      engine.current?.stop();
    } else {
      await unlockAudio();
      setPreview(true);
      engine.current?.start(settings.audio);
    }
  }
  function audioPanel() {
    return (
      <AudioPanel
        value={settings.audio}
        onChange={(audio: AudioSettings) =>
          setSettings((s) => ({ ...s, audio }))
        }
        preview={preview}
        onPreview={() => void togglePreview()}
      />
    );
  }
  function skipIntro() {
    voicePlayer.current?.pause();
    if (voicePlayer.current) {
      voicePlayer.current.onended = null;
      voicePlayer.current.onerror = null;
    }
    setNarrating(false);
    setIntroPaused(false);
    setRunning(true);
  }
  async function cacheMusic() {
    setDownloading(true);
    setDownloadStatus("Guardando las cuatro pistas…");
    try {
      const cache = await caches.open("brisa-media-v1");
      await Promise.all(
        tracks
          .filter((t) => t.file)
          .map((t) => cache.add(new Request(t.file, { cache: "reload" }))),
      );
      setDownloadStatus(
        "Las cuatro pistas están guardadas para escuchar sin conexión.",
      );
    } catch {
      setDownloadStatus(
        "No se completó la descarga. Revisa tu conexión y espacio disponible e inténtalo de nuevo.",
      );
    } finally {
      setDownloading(false);
    }
  }
  function toggleFavorite() {
    setSettings((s) => ({
      ...s,
      favorites: s.favorites.includes(selected.id)
        ? s.favorites.filter((id) => id !== selected.id)
        : [...s.favorites, selected.id],
    }));
  }
  const week = weekDates();
  const activeDays = new Set(history.map((entry) => localDate(entry.date)));
  const weekCount = week.filter((date) => activeDays.has(date)).length;
  const recommendations = [...practices]
    .filter((p) => p.id !== "sigh")
    .sort(
      (a, b) =>
        Number(settings.favorites.includes(b.id)) -
          Number(settings.favorites.includes(a.id)) ||
        history.filter(
          (e) => e.name === b.name && (e.before ?? 0) > (e.after ?? 10),
        ).length -
          history.filter(
            (e) => e.name === a.name && (e.before ?? 0) > (e.after ?? 10),
          ).length,
    )
    .slice(0, 2);
  const paired = history.filter(
    (e) => e.before !== undefined && e.after !== undefined,
  );
  const averageBefore = paired.length
    ? paired.reduce((sum, e) => sum + e.before!, 0) / paired.length
    : 0;
  const averageAfter = paired.length
    ? paired.reduce((sum, e) => sum + e.after!, 0) / paired.length
    : 0;
  const plan = ["sigh", "mindful", "body", "slow", "muscle", "kind", "ground"];
  function setVibration(value: boolean) {
    setHaptics(value);
    if (value) testVibration();
    else vibrate(0);
  }
  function testVibration() {
    if (!hasHaptics) {
      setHapticStatus(
        "Este navegador no ofrece vibración. Prueba Chrome en Android; Safari de iPhone no la admite.",
      );
      return;
    }
    const accepted = vibrate([250, 150, 250]);
    setHapticStatus(
      accepted
        ? "Prueba enviada: dos pulsos. ¿Los sentiste? El navegador no puede confirmar si el motor vibró."
        : "El navegador rechazó la vibración. Abre Brisa directamente en Chrome y vuelve a pulsar Probar vibración.",
    );
  }
  function vibrationHelp() {
    return (
      <div className="space-y-3">
        <Button
          className="h-auto min-h-10 max-w-full whitespace-normal py-2"
          onPress={testVibration}
          variant="light"
          color="primary"
        >
          Probar vibración
        </Button>
        {hapticStatus && (
          <p className="text-xs leading-relaxed text-default-500" role="status">
            {hapticStatus}
          </p>
        )}
        <Accordion variant="splitted" className="px-0">
          <AccordionItem
            key="details"
            title={
              <span className="flex items-center gap-2 text-sm font-medium">
                ¿No sientes la vibración?
              </span>
            }
          >
            <div className="flex flex-col gap-3">
              <p className="text-xs leading-relaxed text-default-500">
                En Android, revisa Ajustes → Sonido y vibración → Respuesta
                háptica o Vibrar al tocar. Los nombres varían según el celular.
                Para probar, desactiva No molestar y el modo silencio, y abre
                esta página directamente en Chrome.
              </p>
              <p className="text-xs leading-relaxed text-default-500">
                Activa Guía con vibración antes de comenzar. Los pulsos
                acompañan los cambios de etapa después de la introducción de
                voz, con la pantalla encendida y Brisa visible. La web no puede
                forzar la vibración si el sistema la bloquea.
              </p>
            </div>
          </AccordionItem>
        </Accordion>
      </div>
    );
  }
  function practiceCard(practice: Practice, compact = false) {
    const Icon = icons[practice.icon];
    return (
      <Card
        key={practice.id}
        isPressable
        fullWidth
        shadow="none"
        radius="none"
        onPress={() => choose(practice)}
        className="practice-card bg-transparent"
      >
        <CardBody className="flex-row items-center gap-4 px-0 py-5 sm:py-6">
          <div
            className={`flex h-16 w-12 shrink-0 items-center justify-center rounded-medium text-primary sm:h-20 sm:w-16 ${practice.tone === "peach" ? "bg-secondary-200 text-secondary-700" : practice.tone === "sand" ? "bg-content2" : "bg-content3"}`}
          >
            <Icon size={26} strokeWidth={1.5} />
          </div>
          <div className="practice-copy min-w-0 flex-1 space-y-1.5 text-left">
            <p className="text-xs text-default-500">{practice.subtitle}</p>
            <h3 className="text-[17px] font-medium tracking-tight">
              {practice.name}
            </h3>
            {settings.favorites.includes(practice.id) && (
              <Chip
                size="sm"
                variant="flat"
                color="primary"
                startContent={<Star size={12} />}
              >
                Favorita
              </Chip>
            )}
            {!compact && (
              <p className="text-sm leading-relaxed text-default-500">
                {practice.description}
              </p>
            )}
            <p className="flex flex-wrap items-center gap-1 text-xs text-default-500">
              <Clock3 size={13} /> {practice.minutes} min · {practice.category}
            </p>
          </div>
          <ArrowRight
            size={18}
            className="hidden shrink-0 text-primary min-[360px]:block"
          />
        </CardBody>
      </Card>
    );
  }

  return (
    <div
      ref={root}
      className="mx-auto min-h-dvh w-full max-w-[744px] bg-background text-foreground pb-28"
    >
      <a href="#main" className="sr-only focus:not-sr-only">
        Ir al contenido
      </a>
      {page !== "session" && (
        <header className="flex h-[88px] items-center justify-between px-6 sm:h-24 sm:px-8">
          <Button
            className="flex items-center gap-2 font-serif text-[30px] font-medium tracking-tight text-primary"
            aria-label="Brisa, inicio"
            onPress={() => go("home")}
            variant="light"
            color="primary"
          >
            <Flower2 size={29} strokeWidth={1.6} />
            brisa
          </Button>
          <Button
            isIconOnly
            variant="light"
            radius="full"
            aria-label="Abrir ajustes"
            color="primary"
            onPress={() => setDrawer("settings")}
          >
            <Settings2 size={21} />
          </Button>
        </header>
      )}
      <main id="main" tabIndex={-1} className="outline-none">
        {page === "home" && (
          <div className="flex flex-col gap-8 px-6 pt-4 sm:px-8 sm:pt-7">
            {reminderDue && (
              <div
                className="flex items-center gap-2 rounded-medium bg-content3 p-3 text-sm"
                role="status"
              >
                <Bell size={19} />
                <p>Es un buen momento para tu pausa.</p>
                <Button
                  aria-label="Descartar recordatorio"
                  onPress={() => setReminderDue(false)}
                  variant="light"
                  color="primary"
                >
                  <X size={18} />
                </Button>
              </div>
            )}
            <section className="order-1 space-y-4">
              <h1 className="font-serif text-[38px] font-medium leading-[1.2] tracking-tight sm:text-[46px]">
                Baja el ritmo.
                <br />
                Vuelve a ti.
              </h1>
              <p className="max-w-[32ch] text-[15px] leading-relaxed text-default-500">
                Una pausa breve puede ser un buen comienzo.
              </p>
            </section>
            <section className="order-4 space-y-4">
              <div className="flex items-center justify-between gap-2">
                <h2 className="text-lg font-medium tracking-tight">
                  Tu semana, a tu ritmo
                </h2>
                <Button
                  onPress={() => setDrawer("space")}
                  variant="light"
                  color="primary"
                  size="sm"
                >
                  {weekCount}/{settings.goal} días
                </Button>
              </div>
              <div className="grid grid-cols-7 gap-2">
                {["L", "M", "M", "J", "V", "S", "D"].map((day, i) => (
                  <Button
                    key={i}
                    aria-label={`Día ${i + 1}: ${practices.find((p) => p.id === plan[i])?.name}`}
                    onPress={() => setPlanDay(i)}
                    color={planDay === i ? "primary" : "default"}
                    variant={planDay === i ? "flat" : "bordered"}
                    size="sm"
                    className="h-[60px] min-w-0 flex-col gap-1 px-1"
                  >
                    <span>{day}</span>
                    <span>
                      {activeDays.has(week[i]) ? <Check size={17} /> : i + 1}
                    </span>
                  </Button>
                ))}
              </div>
              <Button
                className="h-auto min-h-14 w-full justify-between gap-3 whitespace-normal py-2 text-left"
                onPress={() =>
                  choose(practices.find((p) => p.id === plan[planDay])!)
                }
                variant="light"
                color="primary"
              >
                <span>
                  <strong>
                    {practices.find((p) => p.id === plan[planDay])?.name}
                  </strong>
                  <small className="block text-xs">
                    Práctica sugerida para el día {planDay + 1}
                  </small>
                </span>
                <Play size={18} />
              </Button>
            </section>
            <Card
              className="hero-card order-2 rounded-[24px] bg-content2"
              shadow="none"
            >
              <CardBody className="grid gap-0 p-0 sm:min-h-[300px] sm:grid-cols-2 sm:items-center">
                <div className="relative flex h-[195px] items-center justify-center overflow-hidden sm:order-2 sm:h-[300px]">
                  <span
                    aria-hidden="true"
                    className="absolute left-[9%] top-[30%] h-4 w-12 rounded-[50%] bg-background/60"
                  />
                  <span
                    aria-hidden="true"
                    className="absolute right-[10%] top-[43%] h-3 w-8 rounded-[50%] bg-background/60"
                  />
                  <div className="relative w-56 max-w-full sm:w-[270px]">
                    <Mascot still={quiet} />
                  </div>
                </div>
                <div className="flex flex-col items-start gap-3 px-6 pb-6 pt-2 sm:order-1 sm:p-8">
                  <h2 className="text-[25px] font-medium tracking-tight">
                    Respira conmigo
                  </h2>
                  <p className="text-[15px] leading-relaxed text-default-500">
                    Prueba el suspiro cíclico.
                    <br />
                    Yo te acompaño.
                  </p>
                  <Button
                    color="primary"
                    className="primary-button mt-3 h-14 font-medium"
                    fullWidth
                    size="lg"
                    radius="lg"
                    onPress={() => choose(practices[0])}
                  >
                    Comenzar 1 minuto <Play size={16} fill="currentColor" />
                  </Button>
                  <span className="text-xs leading-relaxed text-default-500">
                    Puedes ajustar la duración antes de empezar.
                  </span>
                </div>
              </CardBody>
            </Card>
            <section className="order-3 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <h2 className="text-lg font-medium tracking-tight">
                  ¿Qué necesitas hoy?
                </h2>
              </div>
              <div className="grid grid-cols-3 gap-2">
                {[
                  {
                    text: "Calmarme",
                    icon: Wind,
                    filter: "Calma",
                    tone: "peach",
                  },
                  {
                    text: "Enfocarme",
                    icon: Sun,
                    filter: "Enfoque",
                    tone: "lilac",
                  },
                  {
                    text: "Descansar",
                    icon: Moon,
                    filter: "Descanso",
                    tone: "lavender",
                  },
                ].map((item) => (
                  <Button
                    key={item.text}
                    onPress={() => {
                      setFilter(item.filter);
                      go("practices");
                    }}
                    color="primary"
                    variant="flat"
                    className="h-14 min-w-0 gap-1 px-1 text-xs sm:h-16 sm:gap-2 sm:text-sm"
                  >
                    <item.icon
                      size={19}
                      strokeWidth={1.5}
                      className="shrink-0"
                    />
                    <span>{item.text}</span>
                  </Button>
                ))}
              </div>
            </section>
            <section className="order-5 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <div>
                  <h2 className="text-lg font-medium tracking-tight">
                    Más prácticas
                  </h2>
                </div>
                <Button
                  onPress={() => {
                    setFilter("Todas");
                    go("practices");
                  }}
                  variant="light"
                  color="primary"
                >
                  Ver todas
                </Button>
              </div>
              <div className="grid divide-y divide-divider sm:grid-cols-2 sm:divide-y-0 sm:gap-6">
                {recommendations.map((p) => practiceCard(p, true))}
              </div>
            </section>
          </div>
        )}

        {page === "practices" && (
          <div className="flex flex-col gap-6 px-6 pt-4 sm:px-8 sm:pt-7">
            <section className="space-y-3">
              <h1 className="font-serif text-[36px] font-medium leading-tight tracking-tight sm:text-[40px]">
                Prácticas
              </h1>
              <p className="text-sm text-default-500">
                Respirar, enfocarte o descansar.
                <br />
                Elige por dónde empezar.
              </p>
            </section>
            <div
              className="flex flex-wrap gap-2"
              aria-label="Filtrar prácticas"
            >
              {["Todas", "Calma", "Enfoque", "Descanso", "Favoritas"].map(
                (value) => (
                  <Button
                    key={value}
                    aria-pressed={filter === value}
                    onPress={() => setFilter(value)}
                    color={filter === value ? "primary" : "default"}
                    variant={filter === value ? "solid" : "bordered"}
                    size="md"
                  >
                    {value}
                  </Button>
                ),
              )}
            </div>
            <div className="grid divide-y divide-divider">
              {practices
                .filter(
                  (p) =>
                    filter === "Todas" ||
                    p.category === filter ||
                    (filter === "Favoritas" &&
                      settings.favorites.includes(p.id)),
                )
                .map((p) => practiceCard(p))}
              {filter === "Favoritas" && settings.favorites.length === 0 && (
                <p className="py-8 text-center text-sm text-default-500">
                  Guarda una práctica con la estrella de su panel para
                  encontrarla aquí.
                </p>
              )}
            </div>
          </div>
        )}

        {page === "session" && (
          <div className="mx-auto flex max-w-md flex-col items-center gap-3 px-6 py-4 text-center">
            <header className="flex w-full items-center justify-between">
              <Button
                isIconOnly
                variant="light"
                radius="full"
                aria-label="Salir de la sesión"
                onPress={leave}
              >
                <ArrowLeft size={22} />
              </Button>
              <span className="flex items-center gap-2 font-serif text-[26px] font-medium tracking-tight text-primary">
                <Flower2 size={23} />
                brisa
              </span>
              <Button
                isIconOnly
                variant="light"
                radius="full"
                aria-label="Ajustes de la sesión"
                onPress={() => {
                  voicePlayer.current?.pause();
                  if (narrating) setIntroPaused(true);
                  setRunning(false);
                  setDrawer("settings");
                }}
              >
                <Settings2 size={21} />
              </Button>
            </header>
            {complete ? (
              <section className="flex w-full flex-col items-center gap-5 pb-6">
                <Chip
                  color="primary"
                  variant="flat"
                  startContent={<Check size={14} />}
                >
                  Sesión completada
                </Chip>
                <div className="w-56 max-w-full">
                  <Mascot still={quiet} />
                </div>
                <h1 className="font-serif text-[30px] font-medium leading-tight tracking-tight sm:text-[34px]">
                  Gracias por
                  <br />
                  volver a ti.
                </h1>
                <p>
                  Te regalaste {minutes} {minutes === 1 ? "minuto" : "minutos"}{" "}
                  de presencia.
                  <br />
                  ¿Cómo te sientes ahora?
                </p>
                <div className="flex flex-wrap justify-center gap-2">
                  {["Más tranquilo/a", "Igual", "Con incomodidad"].map(
                    (value) => (
                      <Button
                        key={value}
                        aria-pressed={mood === value}
                        onPress={() => setMood(value)}
                        color={mood === value ? "primary" : "default"}
                        variant={mood === value ? "solid" : "flat"}
                        size="sm"
                      >
                        {value}
                      </Button>
                    ),
                  )}
                </div>
                {mood === "Con incomodidad" && (
                  <p role="status">
                    Deja que tu respiración sea natural. Mira a tu alrededor y
                    siente el apoyo de tus pies.
                  </p>
                )}
                <fieldset className="checkin w-full space-y-3">
                  <legend className="text-sm font-medium">
                    ¿Cuánta tensión notas ahora?{" "}
                    <span className="ml-1 text-xs font-normal text-default-500">
                      Opcional
                    </span>
                  </legend>
                  <div className="grid grid-cols-6 gap-1">
                    {[0, 2, 4, 6, 8, 10].map((value) => (
                      <Button
                        key={value}
                        aria-pressed={after === value}
                        onPress={() => setAfter(value)}
                        color={after === value ? "primary" : "default"}
                        variant={after === value ? "solid" : "flat"}
                        size="sm"
                        className="min-w-0 px-1"
                      >
                        {value}
                      </Button>
                    ))}
                  </div>
                  <p className="text-xs text-default-500">
                    0 = nada de tensión · 10 = mucha tensión
                  </p>
                </fieldset>
                <Button
                  color="primary"
                  radius="lg"
                  className="primary-button"
                  fullWidth
                  size="lg"
                  onPress={leave}
                >
                  Volver al inicio <ArrowRight size={18} />
                </Button>
                {storageNote && <p>{storageNote}</p>}
              </section>
            ) : (
              <>
                <div className="session-title mt-4 space-y-1">
                  <h1 className="font-serif text-[30px] font-medium leading-tight tracking-tight sm:text-[34px]">
                    {selected.name}
                  </h1>
                  <p className="text-sm text-default-500">
                    {selected.subtitle}
                  </p>
                </div>
                <div className="relative flex h-[300px] w-full items-center justify-center">
                  <div className="absolute size-72 rounded-full border border-divider" />
                  <div className="absolute size-60 rounded-full border border-default-200" />
                  <div
                    ref={orb}
                    className="relative flex size-48 items-center justify-center rounded-full bg-secondary-200"
                  >
                    <div className="w-44">
                      <Mascot small still={true} />
                    </div>
                  </div>
                </div>
                <div
                  className="min-h-16 space-y-2"
                  aria-live="polite"
                  aria-atomic="true"
                >
                  <h2 className="font-serif text-[26px] font-medium leading-tight text-primary">
                    {narrating
                      ? "Primero, te acompaño"
                      : running
                        ? phase.label
                        : "A tu ritmo"}
                  </h2>
                  <p className="text-sm leading-relaxed text-default-500">
                    {narrating
                      ? "El reloj comenzará cuando termine la voz."
                      : running
                        ? !isBreathing(selected)
                          ? "Respira de forma natural"
                          : "Sin esfuerzo. Sin prisa."
                        : "Continúa cuando te sientas listo/a."}
                  </p>
                </div>
                <div
                  className="flex items-center justify-center text-4xl tabular-nums text-primary"
                  aria-label={`${Math.floor(remaining / 60)} minutos y ${remaining % 60} segundos restantes`}
                >
                  <NumberFlow
                    value={Math.floor(remaining / 60)}
                    format={{ minimumIntegerDigits: 2 }}
                    animated={!quiet}
                  />
                  <span>:</span>
                  <NumberFlow
                    value={remaining % 60}
                    format={{ minimumIntegerDigits: 2 }}
                    digits={{ 1: { max: 5 } }}
                    animated={!quiet}
                  />
                </div>
                <span className="text-xs text-default-500">
                  Tiempo restante
                </span>
                <Progress
                  aria-label="Progreso de la sesión"
                  value={elapsed}
                  maxValue={total}
                  size="sm"
                  className="max-w-56"
                  showValueLabel={false}
                  disableAnimation={quiet}
                />
                <div className="flex w-full items-center justify-center gap-3">
                  <Button
                    isIconOnly
                    variant="light"
                    radius="full"
                    aria-label="Reiniciar sesión"
                    onPress={() => {
                      voicePlayer.current?.pause();
                      setNarrating(false);
                      setIntroPaused(false);
                      if (voicePlayer.current) {
                        voicePlayer.current.onended = null;
                        voicePlayer.current.currentTime = 0;
                      }
                      elapsedRef.current = 0;
                      setElapsed(0);
                      setRunning(false);
                    }}
                  >
                    <RotateCcw size={21} />
                  </Button>
                  <Button
                    color="primary"
                    radius="full"
                    className="min-w-36"
                    size="lg"
                    onPress={() => {
                      if (narrating && voicePlayer.current) {
                        if (voicePlayer.current.paused) {
                          void voicePlayer.current
                            .play()
                            .then(() => setIntroPaused(false))
                            .catch(() =>
                              setAudioError("No se pudo reanudar la guía."),
                            );
                        } else {
                          voicePlayer.current.pause();
                          setIntroPaused(true);
                        }
                        return;
                      }
                      if (!running) void unlockAudio();
                      setRunning(!running);
                    }}
                  >
                    {(narrating ? !introPaused : running) ? (
                      <Pause size={21} />
                    ) : (
                      <Play size={21} />
                    )}{" "}
                    {narrating
                      ? introPaused
                        ? "Continuar guía"
                        : "Pausar guía"
                      : running
                        ? "Pausar"
                        : "Continuar"}
                  </Button>
                  <Button
                    isIconOnly
                    variant="light"
                    radius="full"
                    aria-label={
                      haptics ? "Desactivar vibración" : "Activar vibración"
                    }
                    isDisabled={!hasHaptics}
                    onPress={() => setVibration(!haptics)}
                    color={haptics ? "primary" : "default"}
                  >
                    <Vibrate size={22} />
                  </Button>
                </div>
                {narrating && (
                  <Button
                    className="h-auto min-h-10 max-w-full whitespace-normal py-2"
                    onPress={skipIntro}
                    variant="light"
                    color="primary"
                  >
                    Saltar introducción y comenzar
                  </Button>
                )}
                <Button
                  onPress={() => {
                    voicePlayer.current?.pause();
                    if (narrating) setIntroPaused(true);
                    setRunning(false);
                    setDrawer("settings");
                  }}
                  variant="light"
                  color="primary"
                >
                  <Music2 size={17} />
                  {tracks.find((t) => t.id === settings.audio.track)?.name}{" "}
                  <Settings2 size={15} />
                </Button>
                {audioError && (
                  <p
                    className="rounded-medium bg-content3 p-3 text-sm text-foreground"
                    role="status"
                  >
                    {audioError}
                  </p>
                )}
                <Button
                  className="h-auto min-h-10 max-w-full whitespace-normal py-2"
                  onPress={leave}
                  variant="light"
                  color="primary"
                >
                  Terminar por ahora
                </Button>
                <p className="text-xs text-default-500">
                  Si algo incomoda, vuelve a respirar naturalmente.
                </p>
                {selected.id !== "ground" && (
                  <Button
                    className="h-auto min-h-10 max-w-full whitespace-normal py-2"
                    onPress={() => {
                      setRunning(false);
                      choose(practices.find((p) => p.id === "ground")!);
                    }}
                    variant="light"
                    color="primary"
                  >
                    Esto me incomoda: cambiar a grounding
                  </Button>
                )}
              </>
            )}
          </div>
        )}
      </main>
      {page !== "session" && (
        <nav
          className="fixed inset-x-0 bottom-0 z-20 mx-auto flex w-full max-w-[680px] items-center gap-2 border-t border-divider bg-background p-3 pb-[max(12px,env(safe-area-inset-bottom))] sm:bottom-4 sm:rounded-large sm:border sm:shadow-sm"
          aria-label="Navegación principal"
        >
          <Button
            aria-current={page === "home" ? "page" : undefined}
            onPress={() => go("home")}
            color={page === "home" ? "primary" : "default"}
            variant={page === "home" ? "flat" : "light"}
            className="h-14 min-w-0 flex-1 flex-col gap-1 text-xs sm:flex-row sm:gap-2"
          >
            <Home size={21} />
            <span>Inicio</span>
          </Button>
          <Button
            aria-current={page === "practices" ? "page" : undefined}
            onPress={() => go("practices")}
            color={page === "practices" ? "primary" : "default"}
            variant={page === "practices" ? "flat" : "light"}
            className="h-14 min-w-0 flex-1 flex-col gap-1 text-xs sm:flex-row sm:gap-2"
          >
            <Flower2 size={22} />
            <span>Prácticas</span>
          </Button>
          <Button
            onPress={() => setDrawer("space")}
            variant="light"
            color="primary"
            className="h-14 min-w-0 flex-1 flex-col gap-1 text-xs sm:flex-row sm:gap-2"
          >
            <Heart size={21} />
            <span>Mi espacio</span>
          </Button>
        </nav>
      )}

      <Drawer
        isOpen={drawer !== null}
        onOpenChange={(open) => {
          if (!open) setDrawer(null);
        }}
        placement="bottom"
        size="3xl"
        scrollBehavior="inside"
        disableAnimation={quiet}
        hideCloseButton
        classNames={{
          base: "mx-auto max-w-[520px] max-h-[85dvh] bg-background sm:mx-auto sm:bottom-4 sm:rounded-[24px]",
          body: "drawer-scroll gap-5 [&>*]:shrink-0",
        }}
      >
        <DrawerContent>
          <DrawerHeader className="flex items-center justify-between gap-3 pb-2 pt-5">
            <h2 className="font-serif text-2xl font-medium leading-tight tracking-tight">
              {drawer === "practice"
                ? selected.name
                : drawer === "settings"
                  ? "Tu forma de estar."
                  : drawer === "space"
                    ? "Tu pequeño espacio."
                    : "Prácticas con contexto"}
            </h2>
            <Button
              isIconOnly
              variant="light"
              aria-label="Cerrar panel"
              onPress={() => setDrawer(null)}
            >
              <X size={20} />
            </Button>
          </DrawerHeader>
          <DrawerBody className="pb-6 text-sm leading-relaxed">
            {drawer === "practice" && (
              <>
                <span className="flex size-14 items-center justify-center rounded-large bg-content3 text-primary">
                  {(() => {
                    const Icon = icons[selected.icon];
                    return <Icon size={30} strokeWidth={1.5} />;
                  })()}
                </span>
                <span className="text-xs text-default-500">
                  {selected.subtitle}
                </span>
                <p className="text-sm text-default-500">
                  {selected.instruction}
                </p>
                <Button
                  className="self-start"
                  aria-pressed={settings.favorites.includes(selected.id)}
                  onPress={toggleFavorite}
                  color={
                    settings.favorites.includes(selected.id)
                      ? "primary"
                      : "default"
                  }
                  variant={
                    settings.favorites.includes(selected.id) ? "solid" : "flat"
                  }
                >
                  <Star
                    size={17}
                    fill={
                      settings.favorites.includes(selected.id)
                        ? "currentColor"
                        : "none"
                    }
                  />
                  {settings.favorites.includes(selected.id)
                    ? "Guardada en favoritas"
                    : "Guardar práctica"}
                </Button>
                <div className="flex items-center gap-2 text-sm font-medium">
                  <Clock3 size={16} />
                  <strong>¿Cuánto tiempo tienes?</strong>
                </div>
                <div className="flex flex-wrap gap-2">
                  {[1, 2, 3, 5, 10].map((value) => (
                    <Button
                      key={value}
                      aria-pressed={minutes === value}
                      onPress={() => setMinutes(value)}
                      color={minutes === value ? "primary" : "default"}
                      variant={minutes === value ? "solid" : "flat"}
                      size="sm"
                    >
                      {value} min {minutes === value && <Check size={14} />}
                    </Button>
                  ))}
                </div>
                {isBreathing(selected) &&
                  selected.phases.some((p) => p.label.startsWith("Pausa")) && (
                    <div className="flex items-center justify-between gap-4 text-sm [&>div]:space-y-1 [&>div>span]:block [&>div>span]:text-xs [&>div>span]:text-default-500">
                      <div>
                        <strong>Omitir retenciones</strong>
                        <span>Conserva inhalación y exhalación</span>
                      </div>
                      <Switch
                        aria-label="Omitir retenciones"
                        isSelected={noHolds}
                        onValueChange={setNoHolds}
                      />
                    </div>
                  )}
                <fieldset className="checkin w-full space-y-3">
                  <legend className="text-sm font-medium">
                    ¿Cuánta tensión notas?{" "}
                    <span className="ml-1 text-xs font-normal text-default-500">
                      Opcional
                    </span>
                  </legend>
                  <div className="grid grid-cols-6 gap-1">
                    {[0, 2, 4, 6, 8, 10].map((value) => (
                      <Button
                        key={value}
                        aria-pressed={before === value}
                        onPress={() => setBefore(value)}
                        color={before === value ? "primary" : "default"}
                        variant={before === value ? "solid" : "flat"}
                        size="sm"
                        className="min-w-0 px-1"
                      >
                        {value}
                      </Button>
                    ))}
                  </div>
                  <p className="text-xs text-default-500">
                    0 = nada · 10 = mucha tensión
                  </p>
                </fieldset>
                <Accordion variant="splitted" className="px-0">
                  <AccordionItem
                    key="details"
                    title={
                      <span className="flex items-center gap-2 text-sm font-medium">
                        <Music2 size={17} /> Música y respiración
                      </span>
                    }
                  >
                    <div className="flex flex-col gap-3">{audioPanel()}</div>
                  </AccordionItem>
                </Accordion>
                <div className="flex items-center justify-between gap-4 text-sm [&>div]:space-y-1 [&>div>span]:block [&>div>span]:text-xs [&>div>span]:text-default-500">
                  <div>
                    <strong>Guía con vibración</strong>
                    <span>
                      {hasHaptics
                        ? "Pulsos suaves entre cada etapa"
                        : "No disponible en este navegador"}
                    </span>
                  </div>
                  <Switch
                    aria-label="Guía con vibración"
                    isSelected={haptics}
                    isDisabled={!hasHaptics}
                    onValueChange={setVibration}
                    color="primary"
                  />
                </div>
                {vibrationHelp()}
                <p className="text-xs leading-relaxed text-default-500">
                  {haptics
                    ? "La vibración empieza al terminar la introducción de voz. "
                    : ""}
                  Respira cómodamente. Si notas mareo o más ansiedad, detente y
                  vuelve a tu respiración natural.
                </p>
                <Button
                  color="primary"
                  radius="lg"
                  className="primary-button"
                  fullWidth
                  size="lg"
                  onPress={start}
                >
                  <Play size={18} fill="currentColor" /> Comenzar mi pausa
                </Button>
                <p className="text-xs text-default-500">
                  Guía visual{settings.audio.breath ? " y sonora" : ""}
                  {settings.audio.track !== "off" ? " con música" : ""}
                </p>
              </>
            )}
            {drawer === "settings" && (
              <>
                <p className="text-sm text-default-500">
                  Pequeños ajustes para sentirte a gusto.
                </p>
                <div className="flex items-center justify-between gap-4 text-sm [&>div]:space-y-1 [&>div>span]:block [&>div>span]:text-xs [&>div>span]:text-default-500">
                  <div>
                    <strong>Vibración suave</strong>
                    <span>
                      {hasHaptics
                        ? "Acompaña las etapas de la práctica"
                        : "Este navegador no admite vibración"}
                    </span>
                  </div>
                  <Switch
                    aria-label="Vibración suave"
                    isDisabled={!hasHaptics}
                    isSelected={haptics}
                    onValueChange={setVibration}
                  />
                </div>
                {vibrationHelp()}
                <div className="flex items-center justify-between gap-4 text-sm [&>div]:space-y-1 [&>div>span]:block [&>div>span]:text-xs [&>div>span]:text-default-500">
                  <div>
                    <strong>Modo oscuro</strong>
                    <span>Tonos cálidos para descansar la vista</span>
                  </div>
                  <Switch
                    aria-label="Modo oscuro"
                    isSelected={settings.dark}
                    onValueChange={(dark) =>
                      setSettings((s) => ({ ...s, dark }))
                    }
                  />
                </div>
                <div className="flex items-center justify-between gap-4 text-sm [&>div]:space-y-1 [&>div>span]:block [&>div>span]:text-xs [&>div>span]:text-default-500">
                  <div>
                    <strong>Menos movimiento</strong>
                    <span>
                      {systemReduced
                        ? "Activado por tu dispositivo"
                        : "Una experiencia visual más quieta"}
                    </span>
                  </div>
                  <Switch
                    aria-label="Menos movimiento"
                    isSelected={quiet}
                    isDisabled={systemReduced}
                    onValueChange={setReduced}
                  />
                </div>
                {audioPanel()}
                <div className="space-y-3">
                  <Button
                    className="h-auto min-h-10 max-w-full whitespace-normal py-2"
                    isDisabled={downloading}
                    onPress={() => void cacheMusic()}
                    variant="light"
                    color="primary"
                  >
                    <Download size={16} />
                    {downloading
                      ? "Descargando…"
                      : "Guardar música sin conexión"}
                  </Button>
                  <p className="text-xs leading-relaxed text-default-500">
                    Cuatro grabaciones, aproximadamente 18 MB. La app sin
                    conexión se activa en la versión de producción después de
                    abrirla una vez.
                  </p>
                  {downloadStatus && (
                    <p
                      className="rounded-medium bg-content3 p-3 text-sm text-foreground"
                      role="status"
                    >
                      {downloadStatus}
                    </p>
                  )}
                </div>
                <Accordion variant="splitted" className="px-0">
                  <AccordionItem
                    key="details"
                    title={
                      <span className="flex items-center gap-2 text-sm font-medium">
                        Guía de voz de {selected.subtitle}
                      </span>
                    }
                  >
                    <div className="flex flex-col gap-3">
                      <p className="text-xs leading-relaxed text-default-500">
                        {narrator.description}. Narración de{" "}
                        <Link href="https://elevenlabs.io" isExternal size="sm">
                          {narrator.provider}
                        </Link>{" "}
                        incluida en la app. El reloj de la práctica comienza al
                        terminar la introducción.
                      </p>
                      {!guide?.available && (
                        <p className="rounded-medium bg-content3 p-3 text-sm text-foreground">
                          El guion está listo. La grabación de ElevenLabs
                          todavía está pendiente de generación.
                        </p>
                      )}
                      <Accordion variant="splitted" className="px-0">
                        <AccordionItem
                          key="details"
                          title={
                            <span className="flex items-center gap-2 text-sm font-medium">
                              Leer introducción
                            </span>
                          }
                        >
                          <div className="flex flex-col gap-3">
                            <p className="text-xs leading-relaxed text-default-500">
                              {scriptTexts[selected.id] ||
                                "La introducción se está cargando."}
                            </p>
                          </div>
                        </AccordionItem>
                      </Accordion>
                      {guide?.available && (
                        <>
                          <div className="flex items-center justify-between gap-4 text-sm [&>div]:space-y-1 [&>div>span]:block [&>div>span]:text-xs [&>div>span]:text-default-500">
                            <strong>Reproducir guía</strong>
                            <Switch
                              aria-label="Reproducir guía de voz"
                              isSelected={settings.voice}
                              onValueChange={(voice) =>
                                setSettings((s) => ({ ...s, voice }))
                              }
                            />
                          </div>
                          <Slider
                            label="Volumen de voz"
                            value={settings.voiceVolume}
                            minValue={0}
                            maxValue={1}
                            step={0.05}
                            formatOptions={{ style: "percent" }}
                            onChange={(volume) =>
                              setSettings((s) => ({
                                ...s,
                                voiceVolume: Number(volume),
                              }))
                            }
                          />
                        </>
                      )}
                    </div>
                  </AccordionItem>
                </Accordion>
                {audioError && (
                  <p
                    className="rounded-medium bg-content3 p-3 text-sm text-foreground"
                    role="status"
                  >
                    {audioError}
                  </p>
                )}
                <Button
                  onPress={() => setDrawer("science")}
                  variant="light"
                  color="primary"
                >
                  <BookOpen size={17} /> Prácticas y evidencia
                </Button>
                <Button
                  color="primary"
                  radius="lg"
                  className="primary-button"
                  fullWidth
                  size="lg"
                  onPress={() => setDrawer(null)}
                >
                  Listo <Check size={18} />
                </Button>
              </>
            )}
            {drawer === "space" && (
              <>
                <p className="text-sm text-default-500">
                  Cada pausa cuenta. También las más pequeñas.
                </p>
                <div className="grid grid-cols-2 gap-3 [&>div]:flex [&>div]:flex-col [&>div]:gap-1 [&_strong]:text-2xl [&_strong]:font-semibold [&_span]:text-xs [&_span]:text-default-500">
                  <div>
                    <strong>{history.length}</strong>
                    <span>pausas completadas</span>
                  </div>
                  <div>
                    <strong>
                      {history.reduce((sum, item) => sum + item.minutes, 0)}
                    </strong>
                    <span>minutos para ti</span>
                  </div>
                </div>
                <section className="space-y-3">
                  <h3 className="text-base font-semibold">
                    Tu objetivo semanal
                  </h3>
                  <div className="flex flex-wrap gap-2">
                    {[3, 5, 7].map((goal) => (
                      <Button
                        key={goal}
                        aria-pressed={settings.goal === goal}
                        onPress={() => setSettings((s) => ({ ...s, goal }))}
                        color={settings.goal === goal ? "primary" : "default"}
                        variant={settings.goal === goal ? "solid" : "flat"}
                      >
                        {goal} días
                      </Button>
                    ))}
                  </div>
                  <p className="text-xs leading-relaxed text-default-500">
                    Esta semana practicaste {weekCount} días. No hay rachas que
                    perder.
                  </p>
                  <div className="grid grid-cols-7 gap-1 text-center text-xs [&>div]:flex [&>div]:flex-col [&>div]:items-center [&>div]:gap-2 [&_span]:text-default-500">
                    {week.map((date, i) => (
                      <div
                        key={date}
                        className={activeDays.has(date) ? "done" : ""}
                      >
                        <span>{["L", "M", "M", "J", "V", "S", "D"][i]}</span>
                        <strong>
                          {activeDays.has(date) ? (
                            <Check size={15} />
                          ) : (
                            Number(date.slice(-2))
                          )}
                        </strong>
                      </div>
                    ))}
                  </div>
                </section>
                {paired.length > 0 && (
                  <section className="space-y-3">
                    <h3 className="text-base font-semibold">
                      Tu tensión antes y después
                    </h3>
                    <div className="flex flex-wrap gap-4 rounded-medium bg-content3 p-3 text-sm">
                      <span>
                        Antes <strong>{averageBefore.toFixed(1)}/10</strong>
                      </span>
                      <span>
                        Después <strong>{averageAfter.toFixed(1)}/10</strong>
                      </span>
                    </div>
                    <p className="text-xs leading-relaxed text-default-500">
                      Promedio de {paired.length}{" "}
                      {paired.length === 1
                        ? "sesión con ambos registros"
                        : "sesiones con ambos registros"}
                      . Es una observación personal, no una medida clínica ni
                      una prueba de eficacia.
                    </p>
                  </section>
                )}
                <Accordion variant="splitted" className="px-0">
                  <AccordionItem
                    key="details"
                    title={
                      <span className="flex items-center gap-2 text-sm font-medium">
                        <Bell size={17} /> Recordar mi pausa
                      </span>
                    }
                  >
                    <div className="flex flex-col gap-3">
                      <div className="flex items-center justify-between gap-4 text-sm [&>div]:space-y-1 [&>div>span]:block [&>div>span]:text-xs [&>div>span]:text-default-500">
                        <div>
                          <strong>Recordatorio al abrir Brisa</strong>
                          <span>
                            Se muestra al volver después de la hora elegida
                          </span>
                        </div>
                        <Switch
                          aria-label="Activar recordatorio"
                          isSelected={settings.reminderEnabled}
                          onValueChange={(reminderEnabled) =>
                            setSettings((s) => ({ ...s, reminderEnabled }))
                          }
                        />
                      </div>
                      <div>
                        <Input
                          label="Hora del recordatorio"
                          type="time"
                          value={settings.reminder}
                          onChange={(e) => {
                            if (e.target.value)
                              setSettings((s) => ({
                                ...s,
                                reminder: e.target.value,
                              }));
                          }}
                        />
                      </div>
                      <Button
                        className="h-auto min-h-10 max-w-full whitespace-normal py-2"
                        onPress={() =>
                          downloadFile(
                            "mi-pausa-brisa.ics",
                            calendarFile(settings.reminder),
                            "text/calendar",
                          )
                        }
                        variant="light"
                        color="primary"
                      >
                        <Download size={16} /> Añadir recordatorio diario al
                        calendario
                      </Button>
                      <p className="text-xs leading-relaxed text-default-500">
                        Importa el archivo en tu calendario para recibir avisos
                        incluso con Brisa cerrada. Los avisos dependen de los
                        ajustes de tu calendario.
                      </p>
                    </div>
                  </AccordionItem>
                </Accordion>
                <h3 className="text-lg font-semibold">Tus pausas recientes</h3>
                {history.length === 0 ? (
                  <div className="flex flex-col items-center gap-2 text-center">
                    <div className="w-28">
                      <Mascot small still={quiet} />
                    </div>
                    <p>Tu primera pausa puede empezar hoy.</p>
                  </div>
                ) : (
                  <div className="divide-y divide-divider [&>div]:flex [&>div]:flex-wrap [&>div]:items-center [&>div]:justify-between [&>div]:gap-2 [&>div]:py-3 [&_small]:text-xs [&_small]:text-default-500 [&_strong]:block [&_strong]:text-sm">
                    {history.slice(0, 5).map((entry, i) => (
                      <div key={`${entry.date}-${i}`}>
                        <span>
                          <strong>{entry.name}</strong>
                          <small>
                            {new Date(entry.date).toLocaleDateString("es-PE", {
                              day: "numeric",
                              month: "short",
                            })}
                          </small>
                        </span>
                        <span>{entry.minutes} min</span>
                        {entry.before !== undefined &&
                          entry.after !== undefined && (
                            <small className="w-full">
                              Tensión {entry.before} → {entry.after}
                            </small>
                          )}
                      </div>
                    ))}
                  </div>
                )}
                <p className="text-xs text-default-500">
                  Tu historial se guarda solo en este navegador.
                </p>
                <div className="flex flex-wrap gap-2">
                  <Button
                    onPress={() =>
                      downloadFile(
                        "brisa-mis-datos.json",
                        JSON.stringify({ history, settings }, null, 2),
                        "application/json",
                      )
                    }
                    variant="light"
                    color="primary"
                  >
                    <Download size={16} /> Exportar mis datos
                  </Button>
                  <Button
                    onPress={() => setDeleteConfirm(true)}
                    variant="light"
                    color="primary"
                  >
                    <Trash2 size={16} /> Borrar mis datos
                  </Button>
                </div>
                {deleteConfirm && (
                  <div
                    className="space-y-3 rounded-medium bg-danger-50 p-3 text-sm"
                    role="alert"
                  >
                    <p>
                      Se borrarán historial, preferencias y cualquier audio
                      importado en versiones anteriores. Esta acción no se puede
                      deshacer.
                    </p>
                    <Button
                      onPress={async () => {
                        try {
                          await clearLegacyVoiceData();
                          localStorage.removeItem("brisa-reminder-day");
                          setHistory([]);
                          setSettings(defaults);
                          voicePlayer.current?.pause();
                          voicePlayer.current = null;
                          setDeleteConfirm(false);
                          setAudioError("");
                        } catch {
                          setStorageNote(
                            "No se pudieron borrar todos los datos. Inténtalo de nuevo.",
                          );
                        }
                      }}
                      variant="light"
                      color="primary"
                    >
                      Sí, borrar datos
                    </Button>
                    <Button
                      onPress={() => setDeleteConfirm(false)}
                      variant="light"
                      color="primary"
                    >
                      Cancelar
                    </Button>
                  </div>
                )}
                {storageNote && (
                  <p
                    role="status"
                    className="rounded-medium bg-content3 p-3 text-sm text-foreground"
                  >
                    {storageNote}
                  </p>
                )}
                <Button
                  color="primary"
                  radius="lg"
                  className="primary-button"
                  fullWidth
                  size="lg"
                  onPress={() => {
                    setDrawer(null);
                    go("practices");
                  }}
                >
                  Encontrar una práctica <ChevronRight size={18} />
                </Button>
              </>
            )}
            {drawer === "science" && (
              <>
                <p className="text-sm text-default-500">
                  Herramientas de bienestar para adultos. Cada persona puede
                  responder de forma distinta.
                </p>
                <div className="space-y-3 text-sm leading-relaxed [&_h3]:font-semibold [&_p]:text-default-600 [&_a]:block [&_a]:text-primary">
                  <h3 className="text-base font-semibold">
                    Qué respalda la investigación
                  </h3>
                  <p>
                    Mindfulness y las técnicas de relajación pueden ayudar con
                    síntomas de estrés y ansiedad. La calidad y el alcance de la
                    evidencia varían; esta app no diagnostica ni reemplaza
                    atención profesional.
                  </p>
                  <a
                    href="https://www.nccih.nih.gov/health/meditation-and-mindfulness-effectiveness-and-safety"
                    target="_blank"
                    rel="noreferrer"
                  >
                    Mindfulness: eficacia y seguridad · NCCIH
                  </a>
                  <a
                    href="https://www.nccih.nih.gov/health/relaxation-techniques-what-you-need-to-know"
                    target="_blank"
                    rel="noreferrer"
                  >
                    Respiración y relajación muscular · NCCIH
                  </a>
                  <h3 className="text-base font-semibold">Suspiro cíclico</h3>
                  <p>
                    Balban et al. (2023) estudiaron cinco minutos diarios
                    durante un mes. Las sesiones breves de Brisa son
                    adaptaciones, no una reproducción de ese protocolo.
                  </p>
                  <a
                    href="https://doi.org/10.1016/j.xcrm.2022.100895"
                    target="_blank"
                    rel="noreferrer"
                  >
                    Leer el estudio original
                  </a>
                  <h3 className="text-base font-semibold">4–7–8 y grounding</h3>
                  <p>
                    La evidencia específica es más limitada. Las retenciones son
                    opcionales y el grounding se ofrece como orientación al
                    entorno, no como tratamiento de una crisis.
                  </p>
                  <h3 className="text-base font-semibold">
                    Cuida tu comodidad
                  </h3>
                  <p>
                    Practica sentado/a o en un lugar seguro, nunca al conducir
                    ni dentro del agua. Si aparece mareo o más malestar, vuelve
                    a respirar naturalmente y detén la práctica. Para síntomas
                    persistentes o intensos, busca apoyo profesional; ante
                    peligro inmediato, contacta a los servicios de emergencia de
                    tu localidad.
                  </p>
                  <h3 className="text-base font-semibold">Música y créditos</h3>
                  {tracks
                    .filter((t) => t.id !== "off")
                    .map((t) => (
                      <a
                        key={t.id}
                        href={t.source}
                        target="_blank"
                        rel="noreferrer"
                      >
                        {t.name} — {t.author} · CC0
                      </a>
                    ))}
                  <p>
                    El audio de fondo es opcional. Elige silencio si te ayuda a
                    concentrarte.
                  </p>
                </div>
                <Button
                  className="h-auto min-h-10 max-w-full whitespace-normal py-2"
                  onPress={() => setDrawer("settings")}
                  variant="light"
                  color="primary"
                >
                  Volver a ajustes
                </Button>
              </>
            )}
          </DrawerBody>
        </DrawerContent>
      </Drawer>
    </div>
  );
}
