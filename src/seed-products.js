const path = require('node:path');
require('dotenv').config({ path: path.resolve(__dirname, '..', '.env') });

const mongoose = require('mongoose');
const Product = require('./models/Product');
const products = require('./data/seed-products.json');

async function seedProducts() {
  try {
    await mongoose.connect(process.env.MONGODB_URI);

    const productsExist = await mongoose.connection.db
      .listCollections({ name: Product.collection.name })
      .hasNext();

    if (productsExist) {
      const legacyProducts = await Product.collection
        .find({ id: { $type: 'number' } })
        .project({ _id: 1, id: 1 })
        .toArray();
      const indexes = await Product.collection.indexes();

      for (const index of indexes) {
        if (index.key.id === 1) await Product.collection.dropIndex(index.name);
      }

      const ordersExist = await mongoose.connection.db
        .listCollections({ name: 'orders' })
        .hasNext();
      if (ordersExist) {
        const orders = mongoose.connection.collection('orders');
        for (const product of legacyProducts) {
          await orders.updateMany(
            { 'items.productId': product.id },
            { $set: { 'items.$[item].productId': product._id.toString() } },
            { arrayFilters: [{ 'item.productId': product.id }] }
          );
        }
      }

      await Product.collection.updateMany({}, { $unset: { id: '' } });
    }

    const productsWithUnsplashImages = await Product.collection
      .find({ images: { $elemMatch: { $regex: '^https?://images\\.unsplash\\.com/' } } })
      .project({ _id: 1, images: 1 })
      .toArray();
    for (const product of productsWithUnsplashImages) {
      await Product.collection.updateOne(
        { _id: product._id },
        {
          $set: {
            images: product.images.map((image) =>
              /^https?:\/\/images\.unsplash\.com\//i.test(image)
                ? '/images/product-placeholder.svg'
                : image
            ),
          },
        },
      );
    }

    for (const product of products) {
      await Product.updateOne(
        { name: product.name },
        { $setOnInsert: product },
        { upsert: true }
      );
    }

    console.log(
      `Seeded ${products.length} products and replaced Unsplash product images on ${productsWithUnsplashImages.length} products with the Alpine placeholder.`,
    );
  } catch (error) {
    console.error('Product seeding failed:', error.message);
    process.exitCode = 1;
  } finally {
    await mongoose.disconnect();
  }
}

seedProducts();
