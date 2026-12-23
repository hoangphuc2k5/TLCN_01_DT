const database = require('../src/config/database/database.config');
const { EDUCATION_LEVELS } = require('../src/utils/common/academics/education-level.util');

async function backfillSchoolEducationLevels(collection) {
  const configurations = EDUCATION_LEVELS.map(level => ({ schoolTypes: [level], levels: [level] }));
  configurations.push({ schoolTypes: ['MULTI', null], levels: EDUCATION_LEVELS });
  const result = await collection.bulkWrite(configurations.map(({ schoolTypes, levels }) => ({
    updateMany: {
      filter: { educationLevels: null, schoolType: { $in: schoolTypes } },
      update: { $set: { educationLevels: levels } },
    },
  })));
  return result.modifiedCount;
}

async function main() {
  try {
    const connection = await database();
    const modified = await backfillSchoolEducationLevels(connection.db.collection('schools'));
    console.log(`Configured education levels for ${modified} schools.`);
  } finally {
    await database.disconnect();
  }
}

if (require.main === module) {
  main().catch(error => {
    console.error(error.message);
    process.exitCode = 1;
  });
}

module.exports = backfillSchoolEducationLevels;
