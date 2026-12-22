export type ProductType = 'standard' | 'age_restricted' | 'pickup_only';
export type SourceWarehouse = string; // 'own' | supplier name (e.g. 'sharg', 'kolba', 'spechurt')
export type FulfillmentRoute = 'own' | 'sourced' | 'pickup';
export type OrderStatus = 'pending_payment' | 'reservation' | 'paid' | 'shipped' | 'delivered' | 'cancelled';
export type ShippingMethod = 'dhl' | 'dpd' | 'inpost_courier' | 'inpost_locker' | 'pickup';

export interface Database {
  public: {
    Tables: {
      shop_categories: {
        Row: {
          id: number;
          name: string;
          parent_id: number | null;
          inventory_id: number;
          created_at: string;
        };
        Insert: {
          id: number;
          name: string;
          parent_id?: number | null;
          inventory_id: number;
          created_at?: string;
        };
        Update: {
          id?: number;
          name?: string;
          parent_id?: number | null;
          inventory_id?: number;
          created_at?: string;
        };
        Relationships: [];
      };
      shop_products: {
        Row: {
          // ── Core (existing) ──────────────────────────────────────────────
          id: number;
          inventory_id: number | null;          // null for XML-sourced products
          sku: string | null;
          ean: string | null;
          name: string;
          description: string | null;
          features: Record<string, string> | null;
          price: number | null;
          tax_rate: number | null;
          stock: number;
          weight: number | null;
          category_id: number | null;
          images: Record<string, string> | null;
          product_type: ProductType;
          source_warehouse: SourceWarehouse | null;
          is_active: boolean;
          synced_at: string | null;
          updated_at: string;
          // ── Source tracking (migration 004) ──────────────────────────────
          connector: string | null;             // 'baselinker' | 'kolba' | 'sharg' | 'spechurt'
          connector_product_id: string | null;  // their ID in their system
          connector_sku: string | null;         // their SKU
          primary_source: string | null;
          // ── Compliance (migration 004) ───────────────────────────────────
          age_min: number;                      // 0 = no restriction, 18, 21
          requires_license: boolean;
          license_category: string | null;      // 'B', 'PAE', etc.
          delivery_allowed: boolean;
          // ── Sync control (migration 004) ─────────────────────────────────
          sync_locked_fields: string[];         // fields sync cannot overwrite
          // ── Admin / review (migration 004) ──────────────────────────────
          review_flags: Array<{ reason: string; detail: string }> | null;
          completeness_score: number;
          notes_internal: string | null;
          // ── Pricing additions (migration 004) ───────────────────────────
          price_purchase: number | null;        // what we pay the supplier
          price_compare: number | null;         // struck-through "was" price
          // ── Display (migration 004) ──────────────────────────────────────
          slug: string | null;
          short_description: string | null;
          is_featured: boolean;
          badge: string | null;
          availability_status: string;
          meta_title: string | null;
          meta_description: string | null;
          // ── Shipping (migration 004) ─────────────────────────────────────
          dimensions: { l: number; w: number; h: number } | null;
          shipping_class: string;
          // ── Filters (migration 014) ──────────────────────────────────────
          brand: string | null;
          // ── Pickup (migration 022) — kept by DB triggers: flags or section 01/02; never written by the app ──
          pickup_only: boolean;
          /** HA-3.04 (migration 021): BL extra field „Grupa wariantów”; null = not grouped (or mixed group) */
          variant_group: string | null;
          /** HA-3.04: BL extra field „Wariant” — the picker label */
          variant_label: string | null;
        };
        Insert: {
          id: number;
          inventory_id?: number | null;
          sku?: string | null;
          ean?: string | null;
          name: string;
          description?: string | null;
          features?: Record<string, string> | null;
          price?: number | null;
          tax_rate?: number | null;
          stock?: number;
          weight?: number | null;
          category_id?: number | null;
          images?: Record<string, string> | null;
          product_type?: ProductType;
          source_warehouse?: SourceWarehouse | null;
          is_active?: boolean;
          synced_at?: string | null;
          updated_at?: string;
          connector?: string | null;
          connector_product_id?: string | null;
          connector_sku?: string | null;
          primary_source?: string | null;
          age_min?: number;
          requires_license?: boolean;
          license_category?: string | null;
          delivery_allowed?: boolean;
          sync_locked_fields?: string[];
          review_flags?: Array<{ reason: string; detail: string }> | null;
          completeness_score?: number;
          notes_internal?: string | null;
          price_purchase?: number | null;
          price_compare?: number | null;
          slug?: string | null;
          short_description?: string | null;
          is_featured?: boolean;
          badge?: string | null;
          availability_status?: string;
          meta_title?: string | null;
          meta_description?: string | null;
          dimensions?: { l: number; w: number; h: number } | null;
          shipping_class?: string;
          brand?: string | null;
          pickup_only?: never;
          variant_group?: string | null;
          variant_label?: string | null;
        };
        Update: {
          id?: number;
          inventory_id?: number | null;
          sku?: string | null;
          ean?: string | null;
          name?: string;
          description?: string | null;
          features?: Record<string, string> | null;
          price?: number | null;
          tax_rate?: number | null;
          stock?: number;
          weight?: number | null;
          category_id?: number | null;
          images?: Record<string, string> | null;
          product_type?: ProductType;
          source_warehouse?: SourceWarehouse | null;
          is_active?: boolean;
          synced_at?: string | null;
          updated_at?: string;
          connector?: string | null;
          connector_product_id?: string | null;
          connector_sku?: string | null;
          primary_source?: string | null;
          age_min?: number;
          requires_license?: boolean;
          license_category?: string | null;
          delivery_allowed?: boolean;
          sync_locked_fields?: string[];
          review_flags?: Array<{ reason: string; detail: string }> | null;
          completeness_score?: number;
          notes_internal?: string | null;
          price_purchase?: number | null;
          price_compare?: number | null;
          slug?: string | null;
          short_description?: string | null;
          is_featured?: boolean;
          badge?: string | null;
          availability_status?: string;
          meta_title?: string | null;
          meta_description?: string | null;
          dimensions?: { l: number; w: number; h: number } | null;
          shipping_class?: string;
          brand?: string | null;
          pickup_only?: never;
          variant_group?: string | null;
          variant_label?: string | null;
        };
        Relationships: [];
      };
      user_profiles: {
        Row: {
          id: string;
          age_verified: boolean;       // schema exists; online verification NOT implemented — do not use to bypass pickup
          age_verified_at: string | null;
          verification_method: string | null;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id: string;
          age_verified?: boolean;
          age_verified_at?: string | null;
          verification_method?: string | null;
          created_at?: string;
          updated_at?: string;
        };
        Update: {
          id?: string;
          age_verified?: boolean;
          age_verified_at?: string | null;
          verification_method?: string | null;
          created_at?: string;
          updated_at?: string;
        };
        Relationships: [];
      };
      cart_items: {
        Row: {
          id: string;
          session_id: string | null;
          user_id: string | null;
          product_id: number;
          quantity: number;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id?: string;
          session_id?: string | null;
          user_id?: string | null;
          product_id: number;
          quantity?: number;
          created_at?: string;
          updated_at?: string;
        };
        Update: {
          id?: string;
          session_id?: string | null;
          user_id?: string | null;
          product_id?: number;
          quantity?: number;
          created_at?: string;
          updated_at?: string;
        };
        Relationships: [];
      };
      orders: {
        Row: {
          id: string;
          user_id: string | null;
          session_id: string | null;
          baselinker_order_id: number | null;
          status: OrderStatus;
          shipping_address: Record<string, unknown> | null;
          total: number | null;
          fulfillment_route: FulfillmentRoute | null;
          tracking_number: string | null;
          shipping_carrier: string | null;
          bl_status_id: number | null;
          order_received_email_sent_at: string | null;
          payment_received_email_sent_at: string | null;
          pickup_confirmed_at: string | null;
          is_test: boolean;
          is_reservation: boolean;
          shipping_method: ShippingMethod | null;
          shipping_cost: number | null;
          delivery_point_id: string | null;
          delivery_point_name: string | null;
          delivery_point_address: string | null;
          delivery_point_postcode: string | null;
          delivery_point_city: string | null;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id?: string;
          user_id?: string | null;
          session_id?: string | null;
          baselinker_order_id?: number | null;
          status?: OrderStatus;
          shipping_address?: Record<string, unknown> | null;
          total?: number | null;
          fulfillment_route?: FulfillmentRoute | null;
          tracking_number?: string | null;
          shipping_carrier?: string | null;
          bl_status_id?: number | null;
          order_received_email_sent_at?: string | null;
          payment_received_email_sent_at?: string | null;
          pickup_confirmed_at?: string | null;
          is_test?: boolean;
          is_reservation?: boolean;
          shipping_method?: ShippingMethod | null;
          shipping_cost?: number | null;
          delivery_point_id?: string | null;
          delivery_point_name?: string | null;
          delivery_point_address?: string | null;
          delivery_point_postcode?: string | null;
          delivery_point_city?: string | null;
          created_at?: string;
          updated_at?: string;
        };
        Update: {
          id?: string;
          user_id?: string | null;
          session_id?: string | null;
          baselinker_order_id?: number | null;
          status?: OrderStatus;
          shipping_address?: Record<string, unknown> | null;
          total?: number | null;
          fulfillment_route?: FulfillmentRoute | null;
          tracking_number?: string | null;
          shipping_carrier?: string | null;
          bl_status_id?: number | null;
          order_received_email_sent_at?: string | null;
          payment_received_email_sent_at?: string | null;
          pickup_confirmed_at?: string | null;
          is_test?: boolean;
          is_reservation?: boolean;
          shipping_method?: ShippingMethod | null;
          shipping_cost?: number | null;
          delivery_point_id?: string | null;
          delivery_point_name?: string | null;
          delivery_point_address?: string | null;
          delivery_point_postcode?: string | null;
          delivery_point_city?: string | null;
          created_at?: string;
          updated_at?: string;
        };
        Relationships: [];
      };
      order_payments: {
        Row: {
          id: string;
          order_id: string;
          p24_session_id: string;
          p24_order_id: number | null;
          amount_grosz: number;
          currency: string;
          status: 'registered' | 'claiming' | 'verified' | 'duplicate_rejected';
          verified_at: string | null;
          claimed_at: string | null;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id?: string;
          order_id: string;
          p24_session_id: string;
          p24_order_id?: number | null;
          amount_grosz: number;
          currency?: string;
          status?: 'registered' | 'claiming' | 'verified' | 'duplicate_rejected';
          verified_at?: string | null;
          claimed_at?: string | null;
          created_at?: string;
          updated_at?: string;
        };
        Update: {
          id?: string;
          order_id?: string;
          p24_session_id?: string;
          p24_order_id?: number | null;
          amount_grosz?: number;
          currency?: string;
          status?: 'registered' | 'claiming' | 'verified' | 'duplicate_rejected';
          verified_at?: string | null;
          claimed_at?: string | null;
          created_at?: string;
          updated_at?: string;
        };
        Relationships: [];
      };
      order_items: {
        Row: {
          id: string;
          order_id: string;
          product_id: number;
          quantity: number;
          unit_price: number;
          product_snapshot: Record<string, unknown> | null;
          created_at: string;
        };
        Insert: {
          id?: string;
          order_id: string;
          product_id: number;
          quantity: number;
          unit_price: number;
          product_snapshot?: Record<string, unknown> | null;
          created_at?: string;
        };
        Update: {
          id?: string;
          order_id?: string;
          product_id?: number;
          quantity?: number;
          unit_price?: number;
          product_snapshot?: Record<string, unknown> | null;
          created_at?: string;
        };
        Relationships: [];
      };
      source_connectors: {
        Row: {
          id: string;
          name: string;
          display_name: string | null;
          xml_url: string;
          auth_type: string;
          auth_config: Record<string, unknown>;
          charset: string;
          feed_type: string;
          extra_config: Record<string, unknown>;
          sync_schedule: string;
          is_active: boolean;
          last_synced_at: string | null;
          last_sync_status: string;
          last_sync_stats: Record<string, unknown>;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id?: string;
          name: string;
          display_name?: string | null;
          xml_url: string;
          auth_type?: string;
          auth_config?: Record<string, unknown>;
          charset?: string;
          feed_type?: string;
          extra_config?: Record<string, unknown>;
          sync_schedule?: string;
          is_active?: boolean;
          last_synced_at?: string | null;
          last_sync_status?: string;
          last_sync_stats?: Record<string, unknown>;
          created_at?: string;
          updated_at?: string;
        };
        Update: {
          id?: string;
          name?: string;
          display_name?: string | null;
          xml_url?: string;
          auth_type?: string;
          auth_config?: Record<string, unknown>;
          charset?: string;
          feed_type?: string;
          extra_config?: Record<string, unknown>;
          sync_schedule?: string;
          is_active?: boolean;
          last_synced_at?: string | null;
          last_sync_status?: string;
          last_sync_stats?: Record<string, unknown>;
          created_at?: string;
          updated_at?: string;
        };
        Relationships: [];
      };
    };
    Views: {
      /** Stock taken by orders (migration 024) — service role only. */
      shop_reserved_stock: {
        Row: { product_id: number; qty: number };
        Relationships: [];
      };
    };
    Functions: {
      next_xml_product_id: {
        Args: Record<string, never>;
        Returns: number;
      };
      checkout_create_order: {
        Args: {
          p_session_id: string;
          p_user_id: string | null;
          p_shipping: Record<string, string>;
          p_fulfillment_route: string;
          p_items: Array<{ product_id: number; quantity: number }>;
          p_pickup_confirmed?: boolean;
          p_shipping_method?: ShippingMethod;
          p_shipping_price?: number | null;
          p_free_threshold?: number | null;
          p_delivery_point?: { id: string; name?: string | null; address?: string | null; postcode?: string | null; city?: string | null } | null;
        };
        Returns: Array<{ order_id: string; order_total: number; order_shipping_cost: number }>;
      };
      hydra_section: {
        Args: { p_category_id: number };
        Returns: string | null;
      };
      shop_listing: {
        Args: {
          p_category_ids: number[] | null;
          p_q: string | null;
          p_in_stock: boolean | null;
          p_min: number | null;
          p_max: number | null;
          p_brand: string | null;
          p_delivery: 'wysylka' | 'odbior' | null;
          p_specs: Record<string, string[]> | null;
          p_sort: 'relevance' | 'name_asc' | 'name_desc' | 'price_asc' | 'price_desc' | 'newest' | null;
          p_page: number | null;
        };
        Returns: ShopListingResult;
      };
      shop_tree: {
        Args: Record<string, never>;
        Returns: ShopTreeResult;
      };
      mark_order_paid: {
        Args: { p_order_id: string };
        Returns: boolean;
      };
      p24_register_attempt: {
        Args: { p_order_id: string; p_session_id: string; p_currency: string };
        Returns: number;
      };
      p24_claim_for_verify: {
        Args: { p_attempt_id: string; p_p24_order_id: number };
        Returns: string;
      };
      p24_release_claim: {
        Args: { p_attempt_id: string };
        Returns: void;
      };
    };
    Enums: {
      product_type: ProductType;
    };
    CompositeTypes: Record<string, never>;
  };
}

export type ShopProduct = Database['public']['Tables']['shop_products']['Row'];
export type ShopCategory = Database['public']['Tables']['shop_categories']['Row'];

/** One shop_listing card: PUBLIC_PRODUCT_COLUMNS without description; stock is net of reservations. */
export type ShopListingItem = Omit<ShopProduct,
  | 'description' | 'inventory_id' | 'synced_at' | 'connector' | 'connector_product_id'
  | 'connector_sku' | 'primary_source' | 'review_flags' | 'completeness_score'
  | 'notes_internal' | 'sync_locked_fields' | 'price_purchase'> & {
  /** HA-3.04 (migration 021): card values over the group's filtered members; an ungrouped
   *  product has price_from = price_to = price, stock_total = stock, variant_count = 1. */
  price_from: number | null;
  price_to: number | null;
  stock_total: number;
  variant_count: number;
};

/** shop_listing() result (migration 019; cards per variant group since 021). */
export interface ShopListingResult {
  items: ShopListingItem[];
  total: number;
  brands: Array<{ brand: string; count: number }>;
  specs: Array<{ key: string; values: Array<{ val: string; count: number }> }>;
  page: number;
  page_size: number;
}

/** shop_tree() result (migration 019): count = cards (021: a variant group counts once) directly in the category. */
export interface ShopTreeResult {
  categories: Array<{ id: number; name: string; parent_id: number | null; count: number }>;
  price: { min: number | null; max: number | null };
}
export type CartItem = Database['public']['Tables']['cart_items']['Row'];
export type Order = Database['public']['Tables']['orders']['Row'];
export type OrderItem = Database['public']['Tables']['order_items']['Row'];
export type OrderPayment = Database['public']['Tables']['order_payments']['Row'];
