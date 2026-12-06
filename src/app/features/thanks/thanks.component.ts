import { Component, inject, OnInit, PLATFORM_ID } from '@angular/core';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { isPlatformBrowser, NgIf } from '@angular/common';
import { Store } from '@ngrx/store';
import { toSignal } from '@angular/core/rxjs-interop';
import { OrderService } from '../../core/services/order.service';
import { OrderResponse } from '../../core/models/order.model';
import { CurrencyCopPipe } from '../../shared/pipes/currency-cop.pipe';
import { OrderNextStepsComponent } from '../../shared/components/order-next-steps/order-next-steps.component';
import { selectIsLoggedIn } from '../../store/auth/auth.selectors';

@Component({
  selector: 'app-thanks',
  standalone: true,
  imports: [RouterLink, NgIf, CurrencyCopPipe, OrderNextStepsComponent],
  templateUrl: './thanks.component.html',
  styleUrl: './thanks.component.scss',
})
export class ThanksComponent implements OnInit {
  private route        = inject(ActivatedRoute);
  private orderService = inject(OrderService);
  private platformId   = inject(PLATFORM_ID);
  private store        = inject(Store);

  isLoggedIn = toSignal(this.store.select(selectIsLoggedIn), { initialValue: false });

  loading = true;
  order: OrderResponse | null = null;
  error  = false;

  ngOnInit() {
    const orderId = Number(this.route.snapshot.queryParamMap.get('order_id'));
    if (!orderId) {
      this.loading = false;
      this.error = true;
      return;
    }
    this.orderService.getOrderById(orderId).subscribe({
      next: order => { this.order = order; this.loading = false; },
      error: () => {
        // Guest order: fall back to sessionStorage (browser only)
        if (isPlatformBrowser(this.platformId)) {
          const cached = sessionStorage.getItem('guest_order');
          if (cached) {
            try {
              const parsed = JSON.parse(cached) as OrderResponse;
              if (parsed.orderId === orderId) {
                this.order = parsed;
                sessionStorage.removeItem('guest_order');
                this.loading = false;
                return;
              }
            } catch { /* ignore */ }
          }
        }
        this.loading = false;
        this.error = true;
      },
    });
  }
}
