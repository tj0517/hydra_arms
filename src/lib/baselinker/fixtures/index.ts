import categoriesData from './categories.json';
import productsData from './products.json';
import { getBlMockOrders } from '../mockCounter';

const INVENTORY_ID = parseInt(process.env.BASELINKER_INVENTORY_ID ?? '35743', 10);

export function getMockResponse(method: string, params: Record<string, unknown>): unknown {
  switch (method) {
    case 'getInventories':
      return {
        status: 'SUCCESS',
        inventories: [
          {
            inventory_id: INVENTORY_ID,
            name: 'Kobold Defense',
            description: 'Kobold',
            languages: ['pl'],
            default_language: 'pl',
            price_groups: [23934],
            default_price_group: 23934,
            warehouses: ['blconnect_6820'],
            default_warehouse: 'blconnect_6820',
            reservations: false,
            is_default: false,
          },
        ],
      };

    case 'getInventoryWarehouses':
      // Mirrors the stock keys used in products.json (`blconnect_6820`) plus an
      // empty one, so bl-inventory-report.ts can be smoke-tested offline.
      return {
        status: 'SUCCESS',
        warehouses: [
          { warehouse_type: 'blconnect', warehouse_id: 6820, name: 'Mock main', description: '', stock_edition: true, is_default: true },
          { warehouse_type: 'bl', warehouse_id: 1, name: 'Mock empty', description: '', stock_edition: true, is_default: false },
        ],
      };

    case 'getInventoryCategories':
      return {
        status: 'SUCCESS',
        categories: categoriesData,
      };

    case 'getInventoryProductsList': {
      const page = (params.page as number) ?? 1;
      // All products on page 1, empty on subsequent pages (mock has no pagination)
      if (page > 1) {
        return { status: 'SUCCESS', products: {} };
      }
      return { status: 'SUCCESS', products: productsData.products_list };
    }

    case 'getInventoryProductsData': {
      const ids = (params.products as string[]) ?? [];
      const result: Record<string, unknown> = {};
      for (const id of ids) {
        const product = (productsData.products_data as Record<string, unknown>)[id];
        if (product) result[id] = product;
      }
      return { status: 'SUCCESS', products: result };
    }

    case 'getInventoryTags':
      return {
        status: 'SUCCESS',
        tags: [
          { tag_id: 1, name: 'auto' },
          { tag_id: 2, name: 'review' },
          { tag_id: 3, name: 'flag' },
          { tag_id: 4, name: 'age_18' },
          // 'approved' intentionally absent — mock simulates a missing tag
        ],
      };

    case 'addOrder':
      return { status: 'SUCCESS', order_id: Math.floor(Math.random() * 900000) + 100000 };

    // HA-3.17: only orders whose status a test has set (dev/bl-mock-counter); as before, an error without any.
    case 'getOrderStatusList': {
      const orders = getBlMockOrders();
      if (!orders.length) break;
      return { status: 'SUCCESS', statuses: orders.map((o) => ({ id: o.status_id, name: o.status_name })) };
    }

    case 'getOrders':
      return {
        status: 'SUCCESS',
        orders: Object.fromEntries(getBlMockOrders().slice(0, 99).map((o) => [o.order_id, { order_id: o.order_id, order_status_id: o.status_id }])),
      };
  }
  return { status: 'ERROR', error_code: 'METHOD_NOT_FOUND', error_message: `Mock: unknown method ${method}` };
}
