import { AfterViewInit, Component, ElementRef, EventEmitter, Input, OnChanges, OnDestroy, Output, SimpleChanges, ViewChild, effect, inject } from '@angular/core';
import * as L from 'leaflet';
import { StoreService } from '../core/store.service';

export interface MapPoint {
  lat: number;
  lng: number;
  label: string;
  color: string;
  text?: string;   // ნიშნულზე დაწერილი (მაგ. რიცხვი)
  sub?: string;    // დამატებითი სტრიქონი ამომხტარ ფანჯარაში
  img?: string;
  group?: string;
}

/** ინტერაქტიული რუკა (Leaflet + OpenStreetMap). იხატება, როცა ეკრანზე გამოჩნდება. */
@Component({
  selector: 'app-leaflet-map',
  template: `<div #host class="map" [style.height.px]="height" role="application" [attr.aria-label]="label"></div>`,
  styles: [`
    :host{display:block;border-radius:inherit;overflow:hidden}
    .map{width:100%;background:var(--soft);z-index:0}
    :host ::ng-deep .pin{display:grid;place-items:center;width:26px;height:26px;border-radius:50% 50% 50% 4px;transform:rotate(-45deg);
      border:2px solid #fff;box-shadow:0 3px 8px rgba(0,0,0,.35);font:700 11px/1 var(--f-body);color:#fff;transition:transform .15s}
    :host ::ng-deep .pin span{transform:rotate(45deg)}
    :host ::ng-deep .pin.on{transform:rotate(-45deg) scale(1.35);z-index:1000}
    :host ::ng-deep .leaflet-popup-content-wrapper{border-radius:12px;font-family:var(--f-body)}
    :host ::ng-deep .leaflet-popup-content{margin:10px 12px;min-width:180px}
    :host ::ng-deep .pp img{display:block;width:100%;height:110px;object-fit:cover;border-radius:8px;margin-bottom:8px}
    :host ::ng-deep .pp b{display:block;font-size:.9rem;line-height:1.35}
    :host ::ng-deep .pp small{display:block;color:#5B6680;margin-top:3px}
    :host ::ng-deep .leaflet-container{font-family:var(--f-body)}
    :host ::ng-deep .cl{display:grid;place-items:center;width:42px;height:42px;border-radius:50%;padding:4px;
      box-shadow:0 4px 12px rgba(0,0,0,.35);transition:transform .15s}
    :host ::ng-deep .cl:hover{transform:scale(1.12)}
    :host ::ng-deep .cl span{display:grid;place-items:center;width:100%;height:100%;border-radius:50%;background:#fff;color:#0B1426;
      font:800 13px/1 var(--f-body)}
    :host ::ng-deep .reset-btn{display:grid;place-items:center;width:34px;height:34px;border:2px solid rgba(0,0,0,.2);border-radius:4px;
      background:#fff;color:#0B1426;cursor:pointer;background-clip:padding-box}
    :host ::ng-deep .reset-btn:hover{background:#f4f4f4}
    :host ::ng-deep .map.dark .leaflet-tile-pane{filter:invert(1) hue-rotate(180deg) brightness(.92) contrast(.9) saturate(.6)}
    :host ::ng-deep .map.dark .leaflet-control-attribution{background:rgba(18,26,44,.8);color:#94A0BA}
    :host ::ng-deep .map.dark .leaflet-control-attribution a{color:#9AB4FF}
  `],
})
export class LeafletMapComponent implements AfterViewInit, OnChanges, OnDestroy {
  @Input() points: MapPoint[] = [];
  @Input() height = 420;
  @Input() selected = -1;
  @Input() label = 'რუკა';
  @Input() world = false;
  /** რამდენად ახლოს მივიდეს რუკა ადგილზე დაჭერისას */
  @Input() focusZoom = 15;
  @Output() pick = new EventEmitter<number>();
  @ViewChild('host') host!: ElementRef<HTMLDivElement>;

  private store = inject(StoreService);
  private map?: L.Map;
  private tiles?: L.TileLayer;
  private layer?: L.LayerGroup;
  private lastFocused = -1;
  private markers: L.Marker[] = [];
  private io?: IntersectionObserver;
  private dark = false;

  constructor() {
    // საიტის ფონის (ღია/მუქი) შეცვლისას რუკაც იცვლება
    effect(() => { if (this.store.dark() !== this.dark) this.setTiles(); });
  }

  ngAfterViewInit() {
    this.io = new IntersectionObserver(e => {
      if (e.some(x => x.isIntersecting) && !this.map) { this.init(); this.io?.disconnect(); }
    }, { rootMargin: '200px' });
    this.io.observe(this.host.nativeElement);
  }

  ngOnChanges(ch: SimpleChanges) {
    if (!this.map) return;
    if (ch['points']) this.draw(true);
    if (ch['selected'] && this.selected !== this.lastFocused) this.focus(this.selected);
  }

  private async init() {
    // მაუსის ბორბლით გადიდება/დაპატარავება (რბილად, ნაბიჯ-ნაბიჯ)
    this.map = L.map(this.host.nativeElement, {
      scrollWheelZoom: true, wheelPxPerZoomLevel: 90, wheelDebounceTime: 30, zoomSnap: 0.5, zoomDelta: 0.5,
      zoomControl: true, worldCopyJump: true, attributionControl: true,
    });
    this.setTiles();
    this.layer = await makeClusterGroup();
    this.layer.addTo(this.map);
    this.addResetButton();
    this.draw(true);
    // ბრაუზერის ზომის ცვლილებისას რუკის გადახატვა
    new ResizeObserver(() => this.map?.invalidateSize()).observe(this.host.nativeElement);
  }

  /**
   * რუკის სურათები: OpenStreetMap (უფასო, API გასაღების გარეშე, საკმარისია წარწერა „© OpenStreetMap“).
   * მუქ ფონზე სურათები CSS ფილტრით მუქდება.
   */
  setTiles() {
    if (!this.map) return;
    this.dark = this.store.dark();
    this.host.nativeElement.classList.toggle('dark', this.dark);
    if (this.tiles) return;
    this.tiles = L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
      maxZoom: 19,
      attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>',
    }).addTo(this.map);
  }

  /** ღილაკი „ყველა“: რუკა უბრუნდება ყველა ადგილის ხედს */
  private addResetButton() {
    const Reset = L.Control.extend({
      options: { position: 'topleft' },
      onAdd: () => {
        const b = L.DomUtil.create('button', 'reset-btn');
        b.type = 'button';
        b.title = 'ყველა ადგილის ნახვა';
        b.setAttribute('aria-label', 'ყველა ადგილის ნახვა');
        b.innerHTML = '<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M15 3h6v6M9 21H3v-6M21 3l-7 7M3 21l7-7"/></svg>';
        L.DomEvent.disableClickPropagation(b);
        L.DomEvent.on(b, 'click', () => this.fitAll());
        return b;
      },
    });
    new Reset().addTo(this.map!);
  }

  fitAll() {
    if (!this.map || !this.points.length) return;
    this.map.closePopup();
    this.lastFocused = -1;
    this.markers.forEach(m => m.getElement()?.querySelector('.pin')?.classList.remove('on'));
    const b = L.latLngBounds(this.points.map(p => [p.lat, p.lng] as [number, number]));
    this.map.flyToBounds(b, { padding: [36, 36], maxZoom: this.world ? 4 : 11, duration: 0.8 });
  }

  private draw(fit: boolean) {
    if (!this.map || !this.layer) return;
    this.layer.clearLayers();
    this.markers = this.points.map((p, i) => {
      const icon = L.divIcon({
        className: '', iconSize: [26, 26], iconAnchor: [13, 26], popupAnchor: [0, -24],
        html: `<div class="pin" style="background:${p.color}"><span>${p.text ?? i + 1}</span></div>`,
      });
      const m = L.marker([p.lat, p.lng], { icon, title: p.label, keyboard: true, color: p.color } as L.MarkerOptions);
      const esc = (s: string) => s.replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]!));
      m.bindPopup(`<div class="pp">${p.img ? `<img src="${esc(p.img)}" alt="" onerror="this.remove()">` : ''}<b>${esc(p.label)}</b>${p.sub ? `<small>${esc(p.sub)}</small>` : ''}</div>`);
      m.on('click', () => { this.focus(i); this.pick.emit(i); });
      m.addTo(this.layer!);
      return m;
    });
    if (fit && this.points.length) {
      const b = L.latLngBounds(this.points.map(p => [p.lat, p.lng] as [number, number]));
      this.map.fitBounds(b, { padding: [36, 36], maxZoom: this.world ? 4 : 11 });
      this.lastFocused = -1;
    }
  }

  /** ადგილზე დაჭერისას რუკა ახლოს მიდის და ხსნის მის ფანჯარას */
  private focus(i: number) {
    const m = this.markers[i];
    if (!m || !this.map) return;
    this.lastFocused = i;
    this.map.closePopup();
    this.map.flyTo(m.getLatLng(), this.focusZoom, { duration: 1.1 });
    this.map.once('moveend', () => {
      const show = () => {
        m.openPopup();
        this.markers.forEach((x, k) => x.getElement()?.querySelector('.pin')?.classList.toggle('on', k === i));
      };
      const g = this.layer as any;
      if (g?.zoomToShowLayer) g.zoomToShowLayer(m, show); else show();
    });
  }

  ngOnDestroy() { this.io?.disconnect(); this.map?.remove(); }
}

/**
 * ახლო-ახლო მდებარე ადგილები ერთ წრედ ერთიანდება (Leaflet.markercluster, უფასო დამატება).
 * წრეზე დაჭერით რუკა ახლოს მიდის და ადგილები ცალ-ცალკე ჩანს.
 * წრის ფერი აჩვენებს, რომელი თემის ადგილებია შიგნით.
 */
async function makeClusterGroup(): Promise<L.LayerGroup> {
  const w = window as any;
  if (!w.L?.MarkerClusterGroup) {
    w.L = w.L ?? Object.assign({}, L);
    await import('leaflet.markercluster');
  }
  return w.L.markerClusterGroup({
    showCoverageOnHover: false,
    maxClusterRadius: 44,
    spiderfyOnMaxZoom: true,
    disableClusteringAtZoom: 14,
    iconCreateFunction: (c: any) => {
      const kids = c.getAllChildMarkers() as any[];
      const count = new Map<string, number>();
      kids.forEach(k => count.set(k.options.color, (count.get(k.options.color) ?? 0) + 1));
      let acc = 0;
      const stops = [...count.entries()].map(([col, n]) => {
        const from = (acc / kids.length) * 360; acc += n;
        return `${col} ${from}deg ${(acc / kids.length) * 360}deg`;
      }).join(',');
      return L.divIcon({ className: '', iconSize: [42, 42], html: `<div class="cl" style="background:conic-gradient(${stops})"><span>${kids.length}</span></div>` });
    },
  });
}
