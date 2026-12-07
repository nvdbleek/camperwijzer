import { describe, expect, it } from 'vitest';
import { render, screen } from '@testing-library/react';
import type { TripWeather, WeatherWarning } from '../../model/weather';
import { weatherCodeInfo } from '../../model/weather';
import { skiTrip } from '../../engine/fixtures';
import { roadLinks, sortWarnings, WeatherBanner, WeatherCard } from './weather';

const w = (id: string, level: WeatherWarning['level'], day = '2030-01-05'): WeatherWarning =>
  ({ id, level, title: `Titel ${id}`, detail: `Uitleg ${id}`, day, moment: 'vertrek-tussenstop@s1', source: 'open-meteo' });

const doc: TripWeather = {
  fetchedAt: Date.UTC(2030, 0, 1, 12),
  points: [{ id: 's2', kind: 'stop', label: 'Camping Voorbeeld', stopId: 's2', elevation: 1180, days: [{ date: '2030-01-06', min: -8, max: -1, snowCm: 12, precipMm: 10, gustKmh: 30, code: 73 }] }],
  legs: [{ moment: 'vertrek-tussenstop@s1', date: '2030-01-05', fromStopId: 's1', toStopId: 's2', label: 'Stellplatz Voorbeeld → Camping Voorbeeld', pointIds: ['s1', 's2'], flags: ['sneeuw'], min: -3, max: 2, snowCm: 4, gustKmh: 40, code: 73 }],
  warnings: [w('a', 'info'), w('b', 'gevaar'), w('c', 'let-op')],
};

describe('weather UI', () => {
  it('sorts worst first and maps codes to Dutch', () => {
    expect(sortWarnings(doc.warnings).map(x => x.id)).toEqual(['b', 'c', 'a']);
    expect(weatherCodeInfo(73)).toEqual({ text: 'Sneeuw', icon: 'snow' });
    expect(weatherCodeInfo(67).text).toBe('IJzel');
    expect(weatherCodeInfo(null).text).toBe('Onbekend');
  });

  it('stop alarms in the card: one per stop, kind and level (the first night)', () => {
    const stop = (id: string, level: WeatherWarning['level'], day: string, title: string): WeatherWarning =>
      ({ id, level, title, detail: '', day, stopId: 's2', moment: null, source: 'open-meteo' });
    const ws = [
      stop('stop-vorst_s2_2030-01-07', 'let-op', '2030-01-07', 'Vorst in Camping Voorbeeld'),
      stop('stop-vorst_s2_2030-01-06', 'let-op', '2030-01-06', 'Vorst in Camping Voorbeeld'),
      stop('stop-vorst_s2_2030-01-08', 'gevaar', '2030-01-08', 'Strenge vorst in Camping Voorbeeld'),
      stop('stop-wind_s2_2030-01-07', 'let-op', '2030-01-07', 'Harde wind in Camping Voorbeeld'),
    ];
    expect(sortWarnings(ws).map(x => x.id)).toEqual(['stop-vorst_s2_2030-01-08', 'stop-vorst_s2_2030-01-06', 'stop-wind_s2_2030-01-07']);
  });

  it('links only for route countries', () => {
    const labels = roadLinks(skiTrip({ countries: ['AT'], stops: [] })).map(l => l.label);
    expect(labels).toContain('ÖAMTC Verkehrsservice');
    expect(labels.some(l => l.startsWith('ADAC'))).toBe(false);
  });

  it('card without data says when it comes', () => {
    render(<WeatherCard trip={skiTrip()} weather={null} loading={false} tz="Europe/Amsterdam" />);
    expect(screen.getByText(/Nog geen weerbericht/)).toBeTruthy();
    expect(screen.getByText('ASFINAG Verkehrsinfo')).toBeTruthy();
  });

  it('card with data: warnings, travel day and stop days', () => {
    render(<WeatherCard trip={skiTrip()} weather={doc} loading={false} tz="Europe/Amsterdam" />);
    expect(screen.getByText('Titel b').closest('li')!.className).toContain('gevaar');
    expect(screen.getByText(/Stellplatz Voorbeeld → Camping Voorbeeld/)).toBeTruthy();
    expect(screen.getByText(/Camping Voorbeeld · ± 1180 m/)).toBeTruthy();
    expect(screen.getAllByText('12 cm').length).toBe(1);
  });

  it('banner shows only let-op/gevaar, nothing when calm', () => {
    const { container, rerender } = render(<WeatherBanner warnings={doc.warnings} trip={skiTrip()} />);
    expect(container.querySelectorAll('.wx-warn')).toHaveLength(2);
    rerender(<WeatherBanner warnings={[w('a', 'info')]} trip={skiTrip()} />);
    expect(container.querySelector('.wx-banner')).toBeNull();
  });
});
