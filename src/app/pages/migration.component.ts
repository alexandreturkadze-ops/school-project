import { Component, HostListener, computed, inject, input, signal } from '@angular/core';
import { DecimalPipe } from '@angular/common';
import { ChartConfiguration as CC } from 'chart.js';
import { StoreService } from '../core/store.service';
import { Project } from '../core/defaults';
import { SURVEY_OPTIONS, SurveyRow } from '../core/migration';
import { IconName } from '../core/icons';
import { ChartComponent } from '../components/chart.component';
import { PhotoComponent } from '../components/photo.component';
import { IconComponent } from '../components/icon.component';
import { FlagComponent } from '../components/flag.component';
import { CountUpDirective } from '../components/count-up.directive';
import { RevealDirective } from '../components/reveal.directive';

type Cfg = CC<any>;
type OptKey = 'georgia' | 'back' | 'stay';
const HUES = ['#E8384F', '#F59F00', '#12B886', '#228BE6', '#7950F2', '#E64980', '#15AABF', '#12B886'];

/** პროექტი „ახალგაზრდობა, მიგრაცია და საქართველოს დემოგრაფიული მომავალი“ */
@Component({
  selector: 'app-migration',
  imports: [DecimalPipe, ChartComponent, PhotoComponent, IconComponent, FlagComponent, CountUpDirective, RevealDirective],
  templateUrl: './migration.component.html',
  styleUrl: './migration.component.scss',
})
export class MigrationComponent {
  store = inject(StoreService);
  readonly project = input.required<Project>();
  readonly opts = SURVEY_OPTIONS;
  readonly active = signal('m1');

  readonly nav: { id: string; n: number; t: string }[] = [
    { id: 'm1', n: 1, t: 'დემოგრაფია' }, { id: 'm2', n: 2, t: 'მიგრაცია' }, { id: 'm3', n: 3, t: 'სხვა მიზეზები' },
    { id: 'm4', n: 4, t: 'ემიგრაციის მიზეზები' }, { id: 'm5', n: 5, t: 'მაგალითები' }, { id: 'm6', n: 6, t: 'კვლევა' },
    { id: 'm7', n: 7, t: 'შედეგები' }, { id: 'm8', n: 8, t: 'დასკვნა' },
  ];
  hue(id: string) { return HUES[(parseInt(id.slice(1), 10) - 1) % HUES.length]; }

  readonly b = computed(() => this.project().blocks ?? {});
  readonly img = computed(() => this.project().images ?? {});
  readonly questions = computed(() => (this.b()['research_q'] ?? '').split('\n').map(s => s.trim()).filter(Boolean));
  readonly authors = computed(() => (this.b()['authors'] ?? '').split(',').map(s => s.trim()).filter(Boolean));
  readonly conclusions = computed(() => (['c1', 'c2', 'c3', 'c4'] as const).map((k, i) => {
    const [title, ...rest] = (this.b()[k] ?? '').split('|');
    return { title: title.trim(), text: rest.join('|').trim(), icon: (['plane', 'trend-down', 'trend-up', 'repeat'] as IconName[])[i], color: HUES[i + 1] };
  }).filter(c => c.title));

  readonly factors: { label: string; icon: IconName }[] = [
    { label: 'შობადობა', icon: 'baby' }, { label: 'სიკვდილიანობა', icon: 'heart' }, { label: 'ეკონომიკური მდგომარეობა', icon: 'briefcase' },
    { label: 'ჯანდაცვა', icon: 'stethoscope' }, { label: 'ურბანიზაცია', icon: 'building' }, { label: 'მიგრაცია', icon: 'plane' },
  ];
  readonly causes: { label: string; icon: IconName; color: string }[] = [
    { label: 'ეკონომიკური სირთულეები', icon: 'briefcase', color: '#F59F00' },
    { label: 'პოლიტიკური არასტაბილურობა', icon: 'landmark', color: '#7950F2' },
    { label: 'უსაფრთხოების პრობლემები', icon: 'shield', color: '#E8384F' },
    { label: 'განათლება', icon: 'cap', color: '#228BE6' },
  ];

  // ---------- კვლევის მონაცემები ----------
  readonly rows = computed<(SurveyRow & { total: number })[]>(() =>
    (this.project().survey ?? []).map(r => ({ ...r, total: r.georgia + r.back + r.stay })));
  readonly sum = computed(() => {
    const r = this.rows();
    const georgia = r.reduce((a, x) => a + x.georgia, 0), back = r.reduce((a, x) => a + x.back, 0), stay = r.reduce((a, x) => a + x.stay, 0);
    const total = georgia + back + stay;
    return { georgia, back, stay, total, abroad: back + stay };
  });
  val(o: OptKey, r: { georgia: number; back: number; stay: number }) { return r[o]; }
  pct(v: number, of: number) { return of ? (v / of) * 100 : 0; }
  readonly first = computed(() => this.rows().at(0));
  readonly last = computed(() => this.rows().at(-1));

  readonly picked = signal('');
  readonly pickedRow = computed(() => this.rows().find(r => r.cls === this.picked()) ?? this.rows().at(-1));

  private readonly th = computed(() => this.store.dark()
    ? { grid: '#1E2840', text: '#94A0BA', card: '#121A2C' } : { grid: '#EBEEF5', text: '#5B6680', card: '#FFFFFF' });

  private donut(r: { georgia: number; back: number; stay: number }): Cfg {
    return {
      type: 'doughnut',
      data: { labels: this.opts.map(o => o.label), datasets: [{ data: this.opts.map(o => r[o.key]), backgroundColor: this.opts.map(o => o.color), borderWidth: 3, borderColor: this.th().card, hoverOffset: 8 }] },
      options: { cutout: '66%', maintainAspectRatio: false, plugins: { legend: { display: false } } },
    };
  }
  readonly cTotal = computed<Cfg>(() => this.donut(this.sum()));
  readonly cPicked = computed<Cfg>(() => this.donut(this.pickedRow() ?? { georgia: 0, back: 0, stay: 0 }));

  /** ყოველი კლასი 100%-იან ზოლად */
  readonly cByClass = computed<Cfg>(() => {
    const r = this.rows(), th = this.th();
    return {
      type: 'bar',
      data: {
        labels: r.map(x => `${x.cls} კლასი`),
        datasets: this.opts.map(o => ({ label: o.label, data: r.map(x => +this.pct(x[o.key], x.total).toFixed(1)), backgroundColor: o.color, borderRadius: 4, barThickness: 30 })),
      },
      options: {
        indexAxis: 'y', maintainAspectRatio: false,
        scales: {
          x: { stacked: true, max: 100, grid: { color: th.grid }, ticks: { color: th.text, callback: (v: number | string) => v + '%' }, border: { display: false } },
          y: { stacked: true, grid: { display: false }, ticks: { color: th.text } },
        },
        plugins: {
          legend: { position: 'bottom', labels: { color: th.text, usePointStyle: true, padding: 16 } },
          tooltip: { callbacks: { label: (c: any) => `${c.dataset.label}: ${c.raw}% (${r[c.dataIndex][this.opts[c.datasetIndex].key]} მოსწ.)` } },
        },
      },
    };
  });

  /** როგორ იცვლება არჩევანი IX-დან XII კლასამდე */
  readonly cTrend = computed<Cfg>(() => {
    const r = this.rows(), th = this.th();
    return {
      type: 'line',
      data: {
        labels: r.map(x => x.cls),
        datasets: this.opts.map(o => ({
          label: o.short, data: r.map(x => x[o.key]), borderColor: o.color, backgroundColor: o.color,
          borderWidth: 3, tension: 0.35, pointRadius: 5, pointHoverRadius: 7,
        })),
      },
      options: {
        maintainAspectRatio: false,
        scales: {
          x: { grid: { display: false }, ticks: { color: th.text } },
          y: { beginAtZero: true, grid: { color: th.grid }, ticks: { color: th.text }, border: { display: false } },
        },
        plugins: { legend: { position: 'bottom', labels: { color: th.text, usePointStyle: true, padding: 16 } } },
      },
    };
  });

  go(id: string) { document.getElementById(id)?.scrollIntoView({ behavior: 'smooth' }); }

  @HostListener('window:scroll')
  onScroll() {
    for (const n of [...this.nav].reverse()) {
      const el = document.getElementById(n.id);
      if (el && el.getBoundingClientRect().top < 200) {
        if (this.active() !== n.id) {
          this.active.set(n.id);
          const chip = document.getElementById('nav-' + n.id), bar = chip?.parentElement;
          if (chip && bar) bar.scrollTo({ left: chip.offsetLeft - bar.clientWidth / 2 + chip.clientWidth / 2, behavior: 'smooth' });
        }
        return;
      }
    }
    this.active.set('m1');
  }
}
