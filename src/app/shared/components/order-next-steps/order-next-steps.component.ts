import { Component, computed, inject, input, LOCALE_ID, OnInit, signal } from '@angular/core';
import { NgFor, NgIf } from '@angular/common';
import { Router, RouterLink } from '@angular/router';
import { Store } from '@ngrx/store';
import { forkJoin, of } from 'rxjs';
import { catchError, map, take } from 'rxjs/operators';
import { OrderResponse } from '../../../core/models/order.model';
import { Product } from '../../../core/models/product.model';
import { ProductService } from '../../../core/services/product.service';
import { addCartItem } from '../../../store/cart/cart.actions';
import { CurrencyCopPipe } from '../../pipes/currency-cop.pipe';
import { estimateDelivery, formatDeliveryWindow } from '../../utils/delivery-estimate';

export const INSTAGRAM_HANDLE = 'forehapp';
export const INSTAGRAM_URL = `https://www.instagram.com/${INSTAGRAM_HANDLE}/`;

const MAX_RECOMMENDATIONS = 2;

/**
 * What comes after placing an order: estimated delivery date, link to track the shipment,
 * products to pair with the purchase and an invitation to follow us on Instagram.
 * Shared by every order confirmation screen.
 */
@Component({
  selector: 'app-order-next-steps',
  standalone: true,
  imports: [NgIf, NgFor, RouterLink, CurrencyCopPipe],
  templateUrl: './order-next-steps.component.html',
  styleUrl: './order-next-steps.component.scss',
  host: { '[class.light]': "theme() === 'light'" },
})
export class OrderNextStepsComponent implements OnInit {
  private productSvc = inject(ProductService);
  private store      = inject(Store);
  private router     = inject(Router);
  private locale     = inject(LOCALE_ID);

  order    = input.required<OrderResponse>();
  loggedIn = input(false);
  theme    = input<'dark' | 'light'>('dark');

  readonly instagramHandle = INSTAGRAM_HANDLE;
  readonly instagramUrl    = INSTAGRAM_URL;

  recommendations = signal<Product[]>([]);
  addingId        = signal<number | null>(null);
  addedIds        = signal<Set<number>>(new Set());

  deliveryText = computed(() =>
    formatDeliveryWindow(estimateDelivery(this.order().createdAt), this.locale));

  deliveryNote = computed(() => {
    const o = this.order();
    if (o.paymentStatus === 'PENDING' && (o.paymentMethod === 'CASH' || o.paymentMethod === 'TRANSFER')) {
      return 'Lo despachamos apenas confirmemos tu pago.';
    }
    if (o.paymentMethod === 'CASH_ON_DELIVERY') return 'Pagas al recibirlo.';
    return 'Te avisaremos por correo cuando salga.';
  });

  trackingLink = computed(() => `/orders/${this.order().orderId}`);

  ngOnInit() {
    this.loadRecommendations();
  }

  /** Products from the same store(s), preferring other categories so they pair with what was bought. */
  private loadRecommendations() {
    const order = this.order();
    const groups = order.sellerGroups ?? [];
    if (!groups.length) return;

    const items = groups.flatMap(g => g.items);
    const boughtTitles = new Set(items.map(i => i.productTitle.trim().toLowerCase()));
    const boughtCategories = new Set(items.map(i => i.categoryName));

    const requests = groups.slice(0, 3).map(g =>
      this.productSvc.getProducts({ storeId: g.storeId, size: 12 }).pipe(
        catchError(() => of([] as Product[])),
      ),
    );

    forkJoin(requests).pipe(
      map(lists => {
        const seen = new Set<number>();
        const candidates = lists.flat().filter(p => {
          if (seen.has(p.id) || boughtTitles.has(p.name.trim().toLowerCase())) return false;
          seen.add(p.id);
          return true;
        });
        const complementary = candidates.filter(p => !boughtCategories.has(p.cat));
        const sameCategory  = candidates.filter(p => boughtCategories.has(p.cat));
        return [...complementary, ...sameCategory].slice(0, MAX_RECOMMENDATIONS);
      }),
      take(1),
    ).subscribe(products => this.recommendations.set(products));
  }

  /** One option → straight to the cart. Several (sizes, colors) → product page to choose. */
  addToCart(product: Product) {
    if (this.addingId() !== null) return;
    this.addingId.set(product.id);
    this.productSvc.getProduct(product.id).pipe(take(1)).subscribe({
      next: detail => {
        this.addingId.set(null);
        const available = (detail?.variants ?? []).filter(v => v.available);
        if (available.length !== 1) {
          this.router.navigate(['/product', product.id]);
          return;
        }
        const variant = available[0];
        this.store.dispatch(addCartItem({
          variantId:    variant.id,
          quantity:     1,
          productTitle: product.name,
          sku:          variant.sku ?? undefined,
          unitPrice:    variant.price ?? product.price,
          imageUrl:     product.image || detail?.image,
        }));
        this.addedIds.update(s => new Set(s).add(product.id));
      },
      error: () => {
        this.addingId.set(null);
        this.router.navigate(['/product', product.id]);
      },
    });
  }

  needsOptions(p: Product): boolean {
    return !!p.variations;
  }
}
