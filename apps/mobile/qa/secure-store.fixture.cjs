const reviewFixtureSecureValues = new Map();
exports.getItemAsync = async key => reviewFixtureSecureValues.get(key) ?? null;
exports.setItemAsync = async (key, value) => { reviewFixtureSecureValues.set(key, value); };
exports.deleteItemAsync = async key => { reviewFixtureSecureValues.delete(key); };
exports.isAvailableAsync = async () => true;
exports.reset = () => { reviewFixtureSecureValues.clear(); };
