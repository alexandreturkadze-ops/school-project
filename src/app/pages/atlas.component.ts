import { Component, HostListener, computed, inject, signal } from '@angular/core';
import { DomSanitizer, SafeResourceUrl } from '@angular/platform-browser';
import { DecimalPipe } from '@angular/common';
import { ChartConfiguration as CC } from 'chart.js';
import { StoreService } from '../core/store.service';
import { ATLAS, AtlasTheme, inGeorgia } from '../core/atlas';
import { ChartComponent } from '../components/chart.component';
import { PhotoComponent } from '../components/photo.component';
import { IconComponent } from '../components/icon.component';
import { CountUpDirective } from '../components/count-up.directive';
import { RevealDirective } from '../components/reveal.directive';
import { LeafletMapComponent, MapPoint } from '../components/leaflet-map.component';

type Cfg = CC<any>;

/** პროექტი „ჩვენი რუკები“: 8 თემატური რუკა */
@Component({
  selector: 'app-atlas',
  imports: [DecimalPipe, ChartComponent, PhotoComponent, IconComponent, CountUpDirective, RevealDirective, LeafletMapComponent],
  templateUrl: './atlas.component.html',
  styleUrl: './atlas.component.scss',
})
export class AtlasComponent {
  store = inject(StoreService);
  readonly themes = ATLAS;
  readonly active = signal('overview');
  readonly short: Record<string, string> = {
    lit: 'ლიტერატურა', myth: 'მითები', water: 'სამკურნალო წყლები', caves: 'მღვიმეები',
    high: 'მაღალი სოფლები', export: 'ექსპორტი', uni: 'უნივერსიტეტები', ancient: 'უძველესი ქალაქები',
  };

  readonly total = ATLAS.reduce((a, t) => a + t.places.length, 0);
  readonly inGe = ATLAS.reduce((a, t) => a + t.places.filter(inGeorgia).length, 0);
  readonly withPhoto = ATLAS.reduce((a, t) => a + t.places.filter(p => p.img).length, 0);

  // ---------- მთავარი რუკა: ყველა ადგილი ----------
  readonly shown = signal<Set<string>>(new Set(ATLAS.map(t => t.id)));
  readonly allPoints = computed<MapPoint[]>(() => ATLAS.filter(t => this.shown().has(t.id)).flatMap(t =>
    t.places.map(p => ({ lat: p.lat, lng: p.lng, label: p.n, color: t.color, text: '', sub: t.title, img: p.img, group: t.id }))));
  toggle(id: string) {
    const s = new Set(this.shown());
    if (s.has(id) && s.size > 1) s.delete(id); else s.add(id);
    this.shown.set(s);
  }
  only(id: string) { this.shown.set(new Set([id])); }
  showAll() { this.shown.set(new Set(ATLAS.map(t => t.id))); }

  // ---------- ინტერაქტიული რუკა ან ორიგინალი Google My Maps ----------
  private sanitizer = inject(DomSanitizer);
  readonly views = signal<Record<string, 'live' | 'google'>>({});
  viewOf(id: string) { return this.views()[id] ?? 'live'; }
  setView(id: string, v: 'live' | 'google') { this.views.set({ ...this.views(), [id]: v }); }
  /** Google My Maps-ის ჩასმა უფასოა და API გასაღებს არ საჭიროებს */
  private embeds = new Map<string, SafeResourceUrl>(ATLAS.map(t => [t.id,
    this.sanitizer.bypassSecurityTrustResourceUrl(t.mapUrl.replace('/maps/d/viewer?', '/maps/d/embed?') + '&ehbc=2E312F')]));
  embed(t: AtlasTheme) { return this.embeds.get(t.id)!; }

  // ---------- თითოეული თემა ----------
  readonly sel = signal<Record<string, number>>({});
  selOf(id: string) { return this.sel()[id] ?? -1; }
  select(id: string, i: number) {
    this.sel.set({ ...this.sel(), [id]: i });
  }
  pointsOf(t: AtlasTheme): MapPoint[] {
    return t.places.map(p => ({ lat: p.lat, lng: p.lng, label: p.n, color: t.color, sub: p.facts[0]?.[1] ?? '', img: p.img }));
  }
  private pointsCache = new Map(ATLAS.map(t => [t.id, this.pointsOf(t)]));
  points(id: string) { return this.pointsCache.get(id) ?? []; }
  isWorld(t: AtlasTheme) { return t.places.some(p => !inGeorgia(p)); }
  geoCount(t: AtlasTheme) { return t.places.filter(inGeorgia).length; }
  hue(i: number) { return ATLAS[i % ATLAS.length].color; }
  initial(n: string) { return n.replace(/[^ა-ჰA-Za-z]/g, '').charAt(0); }
  splitList(v: string) { return v.split(/,\s*/).map(s => s.trim()).filter(Boolean); }

  // ---------- დიაგრამები ----------
  private readonly th = computed(() => this.store.dark()
    ? { grid: '#1E2840', text: '#94A0BA', card: '#121A2C' } : { grid: '#EBEEF5', text: '#5B6680', card: '#FFFFFF' });

  private hbar(labels: string[], data: number[], color: string | string[], unit: string): Cfg {
    const th = this.th();
    return {
      type: 'bar',
      data: { labels, datasets: [{ label: unit, data, backgroundColor: color, borderRadius: 6, barThickness: 16 }] },
      options: {
        indexAxis: 'y', maintainAspectRatio: false, plugins: { legend: { display: false },
          tooltip: { callbacks: { label: (c: any) => `${(c.raw as number).toLocaleString('en-US')} ${unit}` } } },
        scales: {
          x: { grid: { color: th.grid }, ticks: { color: th.text }, border: { display: false } },
          y: { grid: { display: false }, ticks: { color: th.text, autoSkip: false, font: { size: 11 } } },
        },
      },
    };
  }
  private shortName(n: string) { return n.replace(/\s*\(.*?\)\s*/g, ' ').replace(/ სახელობის| სახელმწიფო| სასწავლო/g, '').trim().slice(0, 34); }

  readonly cAltitude = computed<Cfg>(() => {
    const t = ATLAS.find(x => x.id === 'high')!;
    const c = this.hbar(t.places.map(p => p.n), t.places.map(p => p.num ?? 0), '#12B886', 'მ');
    c.options!.scales!['x']!.min = 2000; // განსხვავება რომ ჩანდეს
    return c;
  });
  readonly cPopulation = computed<Cfg>(() => {
    const t = ATLAS.find(x => x.id === 'high')!;
    const s = [...t.places].sort((a, b) => (b.num2 ?? 0) - (a.num2 ?? 0));
    return this.hbar(s.map(p => p.n), s.map(p => p.num2 ?? 0), '#0CA678', 'მცხოვრები');
  });
  readonly cStudents = computed<Cfg>(() => {
    const t = ATLAS.find(x => x.id === 'uni')!;
    return this.hbar(t.places.map(p => this.shortName(p.n)), t.places.map(p => p.num ?? 0),
      t.places.map(p => p.facts[1][1] === 'კერძო' ? '#F59F00' : '#4C6EF5'), 'სტუდენტი');
  });
  readonly uniStats = (() => {
    const t = ATLAS.find(x => x.id === 'uni')!;
    const state = t.places.filter(p => p.facts[1][1] === 'სახელმწიფო');
    const priv = t.places.filter(p => p.facts[1][1] === 'კერძო');
    const sum = (l: typeof state) => l.reduce((a, p) => a + (p.num ?? 0), 0);
    const cities = new Map<string, number>();
    t.places.forEach(p => cities.set(p.facts[0][1], (cities.get(p.facts[0][1]) ?? 0) + 1));
    return { state: state.length, priv: priv.length, stateStudents: sum(state), privStudents: sum(priv), total: sum(t.places),
      cities: [...cities.entries()].sort((a, b) => b[1] - a[1]) };
  })();
  readonly cUniDonut = computed<Cfg>(() => ({
    type: 'doughnut',
    data: { labels: ['სახელმწიფო', 'კერძო'], datasets: [{ data: [this.uniStats.stateStudents, this.uniStats.privStudents], backgroundColor: ['#4C6EF5', '#F59F00'], borderWidth: 3, borderColor: this.th().card }] },
    options: { cutout: '66%', maintainAspectRatio: false, plugins: { legend: { display: false } } },
  }));
  readonly cAncient = computed<Cfg>(() => {
    const t = ATLAS.find(x => x.id === 'ancient')!;
    const s = [...t.places].sort((a, b) => (b.num ?? 0) - (a.num ?? 0));
    return this.hbar(s.map(p => p.n.split(' (')[0]), s.map(p => p.num ?? 0), '#E8384F', 'წელი ძვ. წ.');
  });
  readonly caveStats = (() => {
    const t = ATLAS.find(x => x.id === 'caves')!;
    const by = (k: number) => { const m = new Map<string, number>(); t.places.forEach(p => m.set(p.facts[k][1], (m.get(p.facts[k][1]) ?? 0) + 1)); return [...m.entries()].sort((a, b) => b[1] - a[1]); };
    return { cat: by(0), mun: by(1) };
  })();

  go(id: string) { document.getElementById(id)?.scrollIntoView({ behavior: 'smooth' }); }

  @HostListener('window:scroll')
  onScroll() {
    const ids = ['overview', ...ATLAS.map(t => 'a-' + t.id)];
    for (const id of [...ids].reverse()) {
      const el = document.getElementById(id);
      if (el && el.getBoundingClientRect().top < 200) {
        if (this.active() !== id) {
          this.active.set(id);
          const chip = document.getElementById('nav-' + id), bar = chip?.parentElement;
          if (chip && bar) bar.scrollTo({ left: chip.offsetLeft - bar.clientWidth / 2 + chip.clientWidth / 2, behavior: 'smooth' });
        }
        return;
      }
    }
    this.active.set('overview');
  }
}
