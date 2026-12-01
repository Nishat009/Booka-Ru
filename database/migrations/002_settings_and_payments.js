// 002 — Shop settings and order payments.
//
// Adds the `settings` collection (one document per Admin → Settings section) and extends the
// `orders` validator with delivery fee, currency snapshot, phone and payment fields. Orders
// stored before this migration stay valid: every new field is optional.
const initial = require('./001_initial_schema');

const number = { bsonType: ['int', 'long', 'double', 'decimal'] };

const orders = {
    required: initial.collections.orders.required,
    properties: {
        ...initial.collections.orders.properties,
        subtotal: { ...number, minimum: 0, description: 'price × quantity, in the shop currency.' },
        deliveryFee: { ...number, minimum: 0 },
        currency: {
            bsonType: 'object',
            required: ['code', 'rate', 'decimals'],
            description: 'Currency the customer chose, with the exchange rate from the shop currency at order time.',
            properties: { code: { bsonType: 'string', pattern: '^[A-Z]{3}$' }, symbol: { bsonType: 'string' }, rate: { ...number, minimum: 0, exclusiveMinimum: true }, decimals: { ...number, minimum: 0, maximum: 3 } }
        },
        phone: { bsonType: 'string', maxLength: 40 },
        paymentMethod: { enum: ['cod', 'bkash', 'nagad', 'stripe', 'sslcommerz'] },
        paymentStatus: { enum: ['unpaid', 'pending', 'paid', 'failed', 'refunded'] },
        paymentReference: { bsonType: 'string', maxLength: 120, description: 'Mobile-wallet transaction ID or gateway payment ID.' },
        paymentSessionId: { bsonType: 'string', description: 'Gateway checkout session, used to confirm the payment.' },
        paidAt: { bsonType: ['date', 'null'] },
        returnURL: { bsonType: 'string', description: 'Storefront address the gateway sends the customer back to.' }
    }
};

const collections = {
    settings: {
        required: ['value'],
        properties: {
            value: { bsonType: 'object', description: 'Section values. Secrets are AES-256-GCM sealed when SETTINGS_SECRET is set.' },
            updatedAt: { bsonType: 'date' },
            updatedBy: { bsonType: 'string' }
        }
    },
    orders
};

// settings is read by _id only, so it needs no extra index.
const indexes = { settings: [] };

async function up(db, log = console.log) {
    const existing = new Set((await db.listCollections({}, { nameOnly: true }).toArray()).map(item => item.name));
    for (const [name, schema] of Object.entries(collections)) {
        const options = { validator: { $jsonSchema: { bsonType: 'object', ...schema } }, validationLevel: 'moderate', validationAction: 'error' };
        if (!existing.has(name)) { await db.createCollection(name, options); continue; }
        try {
            await db.command({ collMod: name, ...options });
        } catch (error) {
            if (error.code !== 13) throw error;
            log(`Skipped validator on existing collection "${name}": the database user lacks the collMod privilege.`);
        }
    }
    for (const [name, specs] of Object.entries(indexes)) if (specs.length) await db.collection(name).createIndexes(specs);
}

module.exports = {
    id: '002_settings_and_payments',
    description: 'Add shop settings and order payment fields',
    up,
    collections,
    indexes
};
