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
  @Output() pick = new EventEmitter<number>();
  @ViewChild('host') host!: ElementRef<HTMLDivElement>;

  private store = inject(StoreService);
  private map?: L.Map;
  private tiles?: L.TileLayer;
  private layer = L.layerGroup();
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
    if (ch['selected']) this.focus(this.selected);
  }

  private init() {
    this.map = L.map(this.host.nativeElement, { scrollWheelZoom: false, zoomControl: true, worldCopyJump: true, attributionControl: true });
    this.setTiles();
    this.layer.addTo(this.map);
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

  private draw(fit: boolean) {
    if (!this.map) return;
    this.layer.clearLayers();
    this.markers = this.points.map((p, i) => {
      const icon = L.divIcon({
        className: '', iconSize: [26, 26], iconAnchor: [13, 26], popupAnchor: [0, -24],
        html: `<div class="pin" style="background:${p.color}"><span>${p.text ?? i + 1}</span></div>`,
      });
      const m = L.marker([p.lat, p.lng], { icon, title: p.label, keyboard: true });
      const esc = (s: string) => s.replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]!));
      m.bindPopup(`<div class="pp">${p.img ? `<img src="${esc(p.img)}" alt="" onerror="this.remove()">` : ''}<b>${esc(p.label)}</b>${p.sub ? `<small>${esc(p.sub)}</small>` : ''}</div>`);
      m.on('click', () => this.pick.emit(i));
      m.addTo(this.layer);
      return m;
    });
    if (fit && this.points.length) {
      const b = L.latLngBounds(this.points.map(p => [p.lat, p.lng] as [number, number]));
      this.map.fitBounds(b, { padding: [36, 36], maxZoom: this.world ? 4 : 11 });
    }
  }

  private focus(i: number) {
    this.markers.forEach((m, k) => m.getElement()?.querySelector('.pin')?.classList.toggle('on', k === i));
    const m = this.markers[i];
    if (!m || !this.map) return;
    this.map.flyTo(m.getLatLng(), Math.max(this.map.getZoom(), this.world ? 5 : 10), { duration: 0.8 });
    setTimeout(() => m.openPopup(), 850);
  }

  ngOnDestroy() { this.io?.disconnect(); this.map?.remove(); }
}
