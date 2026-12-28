const UserScan = require('../models/userScan.model');
const ImageAnalysis = require('../models/imageAnalysis.model');

const resolveLegacy = [
  { $lookup: {
    from: ImageAnalysis.collection.name, localField: 'analysis', foreignField: '_id',
    pipeline: [{ $project: { verdict: 1, confidencePercent: 1 } }], as: 'legacy',
  } },
  { $set: {
    verdict: { $ifNull: ['$result.verdict', { $first: '$legacy.verdict' }, 'UNAVAILABLE'] },
    scorePercent: { $ifNull: ['$result.scorePercent', { $first: '$legacy.confidencePercent' }, null] },
  } },
];

exports.getDashboard = async (req, res) => {
  // Group modern snapshots directly. Join only old references and the five preview rows.
  const [data] = await UserScan.aggregate([
    { $match: { user: req.user.id } },
    { $sort: { scannedAt: -1, _id: -1 } },
    { $project: { title: 1, thumbnail: 1, scannedAt: 1, imageHash: 1, analysis: 1,
      'result.verdict': 1, 'result.scorePercent': 1 } },
    { $facet: {
      unique: [{ $group: { _id: '$imageHash' } }, { $count: 'count' }],
      current: [
        { $match: { 'result.verdict': { $ne: null } } },
        { $group: { _id: '$result.verdict', count: { $sum: 1 } } },
      ],
      historical: [
        { $match: { 'result.verdict': null } },
        { $project: { analysis: 1 } },
        ...resolveLegacy,
        { $group: { _id: '$verdict', count: { $sum: 1 } } },
      ],
      recentActivity: [{ $limit: 5 }, ...resolveLegacy, { $project: {
        _id: 0, scanId: '$_id', title: 1, thumbnail: 1, scannedAt: 1, verdict: 1, scorePercent: 1,
      } }],
    } },
  ]).option({ maxTimeMS: 10000 });
  const counts = new Map();
  for (const row of [...data.current, ...data.historical]) {
    counts.set(row._id, (counts.get(row._id) ?? 0) + row.count);
  }
  const totalScans = [...counts.values()].reduce((sum, count) => sum + count, 0);
  const authentic = counts.get('AUTHENTIC') || 0;
  const manipulated = counts.get('MANIPULATED') || 0;
  res.json({
    stats: { totalScans, uniqueImages: data.unique[0]?.count || 0, authentic, manipulated,
      needsReview: totalScans - authentic - manipulated },
    recentActivity: data.recentActivity,
  });
};
