import { Component, computed, inject, LOCALE_ID, OnInit, signal } from '@angular/core';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { DatePipe, NgClass, NgFor, NgIf, TitleCasePipe } from '@angular/common';
import { NavbarComponent } from '../../shared/components/navbar/navbar.component';
import { CurrencyCopPipe } from '../../shared/pipes/currency-cop.pipe';
import { OrderService } from '../../core/services/order.service';
import { OrderResponse, OrderSellerGroup } from '../../core/models/order.model';
import { SeoService } from '../../core/services/seo.service';
import { estimateDelivery, formatDeliveryWindow } from '../../shared/utils/delivery-estimate';
import { INSTAGRAM_HANDLE, INSTAGRAM_URL } from '../../shared/components/order-next-steps/order-next-steps.component';

export interface TrackingStep {
  label: string;
  done: boolean;
  current: boolean;
  date: string | null;
  detail?: string;
}

/** Order of the shipping states, used to know which steps are already behind. */
const GROUP_PROGRESS: Record<string, number> = { PENDING: 0, PREPARING: 1, SHIPPED: 2, DELIVERED: 3 };

@Component({
  selector: 'app-order-tracking',
  standalone: true,
  imports: [NgIf, NgFor, NgClass, DatePipe, TitleCasePipe, RouterLink, NavbarComponent, CurrencyCopPipe],
  templateUrl: './order-tracking.component.html',
  styleUrl: './order-tracking.component.scss',
})
export class OrderTrackingComponent implements OnInit {
  private route        = inject(ActivatedRoute);
  private orderService = inject(OrderService);
  private seo          = inject(SeoService);
  private locale       = inject(LOCALE_ID);

  readonly instagramHandle = INSTAGRAM_HANDLE;
  readonly instagramUrl    = INSTAGRAM_URL;

  loading  = signal(true);
  notFound = signal(false);
  order    = signal<OrderResponse | null>(null);
  copiedGroupId = signal<number | null>(null);

  private activeGroups = computed(() =>
    (this.order()?.sellerGroups ?? []).filter(g => g.status !== 'CANCELLED'));

  /** Headline for the whole order: delivered, cancelled or the estimated window. */
  headline = computed<{ kind: 'cancelled' | 'delivered' | 'estimate'; text: string } | null>(() => {
    const order = this.order();
    if (!order) return null;
    const active = this.activeGroups();

    if (order.paymentStatus === 'CANCELLED' || !active.length) {
      return { kind: 'cancelled', text: 'Este pedido fue cancelado' };
    }
    if (active.every(g => g.status === 'DELIVERED')) {
      const last = active.map(g => g.deliveredAt).filter((d): d is string => !!d).sort().pop();
      return { kind: 'delivered', text: last ? `Entregado el ${this.formatDay(last)}` : 'Entregado' };
    }
    return { kind: 'estimate', text: formatDeliveryWindow(estimateDelivery(order.createdAt), this.locale) };
  });

  stepsByGroup = computed<Record<number, TrackingStep[]>>(() => {
    const order = this.order();
    if (!order) return {};
    return Object.fromEntries(order.sellerGroups.map(g => [g.groupId, this.buildSteps(order, g)]));
  });

  ngOnInit() {
    const orderId = Number(this.route.snapshot.paramMap.get('id'));
    this.seo.set({ title: `Seguimiento del pedido #${orderId}` });
    if (!orderId) {
      this.loading.set(false);
      this.notFound.set(true);
      return;
    }
    this.orderService.getOrderById(orderId).subscribe({
      next: order => { this.order.set(order); this.loading.set(false); },
      error: () => { this.notFound.set(true); this.loading.set(false); },
    });
  }

  private buildSteps(order: OrderResponse, group: OrderSellerGroup): TrackingStep[] {
    const progress = GROUP_PROGRESS[group.status] ?? 0;
    const paid = order.paymentStatus === 'PAYMENT_CONFIRMED' || order.paymentStatus === 'PAID';
    const steps: TrackingStep[] = [];

    steps.push({ label: 'Pedido recibido', done: true, current: false, date: order.createdAt });

    // Cash on delivery is paid at the door, so there's no payment step before shipping.
    if (order.paymentMethod !== 'CASH_ON_DELIVERY') {
      steps.push({
        label: 'Pago confirmado',
        done: paid || progress > 0,
        current: false,
        date: null,
        detail: !paid && progress === 0 ? this.pendingPaymentText(order) : undefined,
      });
    }

    steps.push({ label: 'Preparando tu pedido', done: progress >= 1, current: false, date: group.preparedAt ?? null });
    steps.push({
      label: 'En camino',
      done: progress >= 2,
      current: false,
      date: group.shippedAt,
      detail: progress >= 2 && !group.trackingNumber ? 'La tienda te lo entrega directamente' : undefined,
    });
    steps.push({
      label: order.paymentMethod === 'CASH_ON_DELIVERY' ? 'Entregado y pagado' : 'Entregado',
      done: progress >= 3,
      current: false,
      date: group.deliveredAt ?? null,
      detail: order.paymentMethod === 'CASH_ON_DELIVERY' && progress < 3 ? this.cashOnDeliveryText(order) : undefined,
    });

    // The first pending step is the one in progress
    const next = steps.find(s => !s.done);
    if (next) next.current = true;
    return steps;
  }

  copyTracking(group: OrderSellerGroup) {
    if (!group.trackingNumber || typeof navigator === 'undefined' || !navigator.clipboard) return;
    navigator.clipboard.writeText(group.trackingNumber).then(() => {
      this.copiedGroupId.set(group.groupId);
      setTimeout(() => this.copiedGroupId.set(null), 2000);
    }).catch(() => {});
  }

  itemAttributes(attrs: { attribute: string; value: string }[]): string {
    return attrs.map(a => a.value).join(' · ');
  }

  /** With several stores each one collects its part at the door, so the amount only shows for a single one. */
  private cashOnDeliveryText(order: OrderResponse): string {
    return order.sellerGroups.length === 1
      ? `Pagas ${new CurrencyCopPipe().transform(order.total)} en efectivo al recibirlo`
      : 'Pagas en efectivo al recibirlo';
  }

  private pendingPaymentText(order: OrderResponse): string {
    if (order.paymentMethod === 'MERCADO_PAGO') return 'Completa el pago en MercadoPago para que lo preparemos.';
    return 'Lo confirmamos en máximo 24 horas.';
  }

  private formatDay(date: string): string {
    return new DatePipe(this.locale).transform(date, "EEEE d 'de' MMMM") ?? '';
  }
}
