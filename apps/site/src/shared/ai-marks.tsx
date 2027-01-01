// The AI programs Kinemate works with, and their marks in one colour. Both are the app's own.
import { markOf } from "@/components/provider-mark";
import { type ProviderId, PROVIDERS } from "@/components/provider/providers";

export const AIS: { id: ProviderId; name: string }[] = PROVIDERS.map(({ id, name }) => ({ id, name }));
export const AiMarks = () =>
  AIS.map(({ id }) => (
    <svg key={id} viewBox="0 0 24 24" fill="currentColor" aria-hidden>
      <path d={markOf(id).path} />
    </svg>
  ));
