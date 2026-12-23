import { Button, Card, CardBody, Slider, Switch, Link } from "@heroui/react";
import { Headphones, Pause, Play, Volume2, Wind } from "lucide-react";
import { tracks, type AudioSettings } from "./audio";

type Props = {
  value: AudioSettings;
  onChange: (value: AudioSettings) => void;
  preview: boolean;
  onPreview: () => void;
};

export default function AudioPanel({
  value,
  onChange,
  preview,
  onPreview,
}: Props) {
  const track = tracks.find((item) => item.id === value.track);
  return (
    <section className="flex flex-col gap-4" aria-label="Sonido y música">
      <h3 className="flex items-center gap-2 text-lg font-medium tracking-tight">
        <Headphones size={19} /> Tu ambiente
      </h3>
      <div
        className="flex flex-col gap-2"
        role="group"
        aria-label="Elegir música"
      >
        {tracks.map((item) => (
          <Card
            key={item.id}
            isPressable
            fullWidth
            shadow="none"
            onPress={() => onChange({ ...value, track: item.id })}
            aria-pressed={value.track === item.id}
            className={
              value.track === item.id
                ? "border border-primary/50 bg-content3"
                : "border border-divider bg-transparent"
            }
          >
            <CardBody className="flex-row items-center gap-3 p-3 text-left">
              <div
                className="flex size-10 shrink-0 items-center justify-center rounded-medium bg-default-100 text-primary"
                aria-hidden="true"
              >
                {item.id === "off" ? (
                  <Volume2 size={18} />
                ) : (
                  <Headphones size={18} />
                )}
              </div>
              <div className="min-w-0 flex-1">
                <p className="text-sm font-medium">{item.name}</p>
                <p className="text-xs text-default-500">{item.style}</p>
              </div>
              {value.track === item.id && (
                <span
                  aria-hidden="true"
                  className="size-2 shrink-0 rounded-full bg-primary"
                />
              )}
            </CardBody>
          </Card>
        ))}
      </div>
      {value.track !== "off" && (
        <>
          <Button
            variant="flat"
            color="primary"
            onPress={onPreview}
            startContent={preview ? <Pause size={16} /> : <Play size={16} />}
          >
            {preview ? "Detener muestra" : "Escuchar muestra"}
          </Button>
          <Slider
            label="Volumen de música"
            value={value.musicVolume}
            minValue={0}
            maxValue={1}
            step={0.05}
            formatOptions={{ style: "percent" }}
            onChange={(volume) =>
              onChange({ ...value, musicVolume: Number(volume) })
            }
          />
        </>
      )}
      <div className="flex items-center justify-between gap-4">
        <div>
          <p className="flex items-center gap-2 text-sm font-medium">
            <Wind size={16} /> Sonido de respiración
          </p>
          <p className="text-xs text-default-500">
            Aire suave al inhalar y al exhalar
          </p>
        </div>
        <Switch
          aria-label="Sonido de respiración"
          isSelected={value.breath}
          onValueChange={(breath) => onChange({ ...value, breath })}
        />
      </div>
      {value.breath && (
        <Slider
          label="Volumen de respiración"
          value={value.breathVolume}
          minValue={0}
          maxValue={1}
          step={0.05}
          formatOptions={{ style: "percent" }}
          onChange={(volume) =>
            onChange({ ...value, breathVolume: Number(volume) })
          }
        />
      )}
      {track?.file && (
        <p className="text-xs text-default-500">
          {track.author} ·{" "}
          <Link href={track.source} isExternal size="sm">
            Fuente y licencia CC0
          </Link>
        </p>
      )}
      <p className="text-xs text-default-500">
        Elige silencio si te ayuda a concentrarte. Empieza a volumen bajo.
      </p>
    </section>
  );
}
