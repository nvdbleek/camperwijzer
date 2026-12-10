import { useMemo } from 'react';
import type { Check, Trip } from '../../model/types';
import { listFor, matchRestrictions, momentsOf, restrictionIds, schedule, type EngineInput } from '../../engine';
import { useChecks, useCustom, useTrip, useVehicle } from './data';
import { useContent } from './content';
import { useRecurring } from './recurringData';
import { useWeather } from './weather';
import { weatherFlagsByMoment } from '../../model/weather';
import { useHome } from '../../lib/groupOps';
import { restrictionsFor } from '../../data/localized/restrictions';
import { useLang } from '../../i18n';
import { useDocuments } from '../documents/hooks';
import { useSession } from '../../app/session';

/** Everything the engine needs for one trip, live from Firestore. */
export function useTripModel(g: string | null, id: string | undefined, groupTz?: string) {
  const trip = useTrip(g, id);
  const vehicle = useVehicle(g, trip.data?.vehicleId);
  const checks = useChecks(g, id);
  const custom = useCustom(g, id);
  const recurring = useRecurring(g);
  const content = useContent();
  // Travel documents (adults only): tasks like "IMV printen" drop out once the document is stored.
  const adult = useSession().me?.role !== 'kind';
  const docs = useDocuments(g, adult);
  const weather = useWeather(g, id);
  const weatherFlags = useMemo(() => weatherFlagsByMoment(weather.data), [weather.data]);
  const home = useHome().data;
  const restrictionData = restrictionsFor(useLang());
  // Tunnels, passes and zones near the stops and straight-line legs (src/engine/restrictions.ts); home stays local.
  const restrictions = useMemo(() => (trip.data
    ? matchRestrictions({ ...trip.data, stops: trip.data.stops ?? [], countries: trip.data.countries ?? [] }, vehicle.data, restrictionData, home)
    : []), [trip.data, vehicle.data, restrictionData, home]);

  const checkMap = useMemo(() => {
    const m: Record<string, Check> = {};
    for (const c of checks.data) m[c.id] = c;
    return m;
  }, [checks.data]);

  const input: EngineInput | null = useMemo(() => {
    if (!trip.data) return null;
    const t: Trip = { ...trip.data, stops: trip.data.stops ?? [], assignments: trip.data.assignments ?? {}, countries: trip.data.countries ?? [] };
    const done: Record<string, boolean> = {};
    for (const [k, c] of Object.entries(checkMap)) if (c.done) done[k] = true;
    return { trip: t, vehicle: vehicle.data, content, custom: custom.data, recurring: recurring.data, done, weather: weatherFlags, restrictions: restrictionIds(restrictions),
      // Unknown while loading or for kids: those tasks stay.
      documents: adult && !docs.loading ? docs.data : undefined };
  }, [trip.data, vehicle.data, content, custom.data, recurring.data, checkMap, weatherFlags, restrictions, adult, docs.loading, docs.data]);

  const moments = useMemo(() => (input ? momentsOf(input.trip) : []), [input]);
  const sched = useMemo(() => (input ? schedule(input.trip, { timezone: groupTz || input.trip.timezone }) : []), [input, groupTz]);

  return {
    trip: input?.trip ?? null,
    loading: trip.loading,
    error: trip.error,
    vehicleMissing: !!trip.data?.vehicleId && !vehicle.loading && !vehicle.data,
    input, moments, sched, checkMap,
    weather: weather.data, weatherLoading: weather.loading,
    restrictions,
    listFor: (ref: Parameters<typeof listFor>[0]) => (input ? listFor(ref, input) : []),
  };
}
