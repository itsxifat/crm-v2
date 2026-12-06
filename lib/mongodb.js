import mongoose from 'mongoose'

const MONGODB_URI = process.env.MONGODB_URI

if (!MONGODB_URI) {
  throw new Error('Please define the MONGODB_URI environment variable in .env')
}

// Cache connection across hot reloads in development. Keyed by mongoose instance:
// separately bundled server code (e.g. the instrumentation hook that runs the mail
// worker) can load its own copy of mongoose, and handing it another instance's
// connection leaves its models unconnected ("buffering timed out").
const caches = globalThis._mongooseCaches ?? (globalThis._mongooseCaches = new WeakMap())
if (!caches.has(mongoose)) caches.set(mongoose, { conn: null, promise: null })
const cached = caches.get(mongoose)

/**
 * With bufferCommands off, mongoose does not wait for the connection when a model is
 * compiled while it is still opening: that model's init() (create the collection, build
 * its indexes) fails with "Cannot read properties of undefined (reading
 * 'createCollection')", and Model.init() returns that same failure for the life of the
 * process. Run those inits again once the connection is open.
 */
function retryFailedModelInits(conn) {
  for (const model of Object.values(conn?.connection?.models ?? {})) {
    const init = model.$init
    if (!init || typeof init.then !== 'function') continue
    init.then(null, () => {
      if (model.$init !== init) return   // already retried
      model.$init = null
      model.init().catch(() => {})
    })
  }
}

export async function connectDB() {
  if (cached.conn) return cached.conn

  if (!cached.promise) {
    cached.promise = mongoose.connect(MONGODB_URI, {
      bufferCommands: false,
    })
  }

  try {
    cached.conn = await cached.promise
  } catch (err) {
    // Don't cache a failed connect — let the next call retry.
    cached.promise = null
    throw err
  }

  retryFailedModelInits(cached.conn)

  // Drop the old non-partial employeeId unique index if it still exists.
  // The new index uses partialFilterExpression so null/absent values are not indexed.
  try {
    const db = cached.conn.connection.db
    const indexes = await db.collection('employees').indexes()
    const old = indexes.find(
      ix => ix.name === 'employeeId_1' && !ix.partialFilterExpression
    )
    if (old) {
      await db.collection('employees').dropIndex('employeeId_1')
      console.log('[DB] Dropped legacy employeeId_1 index — will be recreated with partialFilterExpression')
    }
  } catch (e) {
    // Collection may not exist yet on first run; safe to ignore
  }

  // Same for the legacy unique+sparse Freelancer inviteToken index: sparse still
  // indexes explicit nulls, so only one freelancer could ever hold a null token.
  try {
    const db = cached.conn.connection.db
    const indexes = await db.collection('freelancers').indexes()
    const old = indexes.find(
      ix => ix.name === 'inviteToken_1' && !ix.partialFilterExpression
    )
    if (old) {
      await db.collection('freelancers').dropIndex('inviteToken_1')
      await db.collection('freelancers').createIndex(
        { inviteToken: 1 },
        { name: 'inviteToken_1', unique: true, partialFilterExpression: { inviteToken: { $type: 'string' } } }
      )
      console.log('[DB] Replaced legacy inviteToken_1 index with a partial unique index')
    }
  } catch (e) {
    // Collection may not exist yet on first run; safe to ignore
  }

  return cached.conn
}

export default connectDB
