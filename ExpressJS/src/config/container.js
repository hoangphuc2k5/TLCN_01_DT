const fs = require('node:fs');
const path = require('node:path');
const mongoose = require('mongoose');
const logger = require('./logger/logger.config');
const eventBus = require('./events/event-bus.config');

const filesIn = root => fs.readdirSync(root, { withFileTypes: true }).flatMap(entry => {
  const target = path.join(root, entry.name);
  return entry.isDirectory() ? filesIn(target) : [target];
});

const loadFeatureModules = (root, suffix) => {
  const entries = {};
  for (const file of filesIn(root).filter(f => f.endsWith(`.${suffix}.js`))) {
    const key = path.basename(file, `.${suffix}.js`);
    if (entries[key]) {
      throw new Error(`Duplicate ${suffix} module key "${key}": ${entries[key].file} and ${file}`);
    }
    entries[key] = { file, mod: require(file) };
  }
  return Object.fromEntries(Object.entries(entries).map(([k, v]) => [k, v.mod]));
};

const models = loadFeatureModules(path.join(__dirname, '../models'), 'model');
const repositoryClasses = {};
for (const file of filesIn(path.join(__dirname, '../repository'))
  .filter(file => file.endsWith('.repository.js') && path.basename(file) !== 'base.repository.js')) {
  const feature = path.basename(file, '.repository.js');
  (repositoryClasses[feature] ||= []).push(require(file));
}

const repositoryCache = {};
const repositories = new Proxy(repositoryCache, {
  get(cache, feature) {
    if (typeof feature !== 'string') return cache[feature];
    if (cache[feature]) return cache[feature];
    const classes = repositoryClasses[feature];
    if (!classes) return undefined;
    const shared = feature === 'shared' ? undefined : repositories.shared;
    const instances = classes.map(Repository => new Repository({
      models,
      shared,
      database: mongoose,
      eventBus,
    }));
    const boundMethods = new Map();
    cache[feature] = new Proxy({}, {
      get(_target, property) {
        if (boundMethods.has(property)) return boundMethods.get(property);
        for (const instance of instances) {
          const value = instance[property];
          if (typeof value === 'function') {
            const bound = value.bind(instance);
            boundMethods.set(property, bound);
            return bound;
          }
          if (value !== undefined) return value;
        }
        return undefined;
      },
    });
    return cache[feature];
  },
});

const serviceClasses = loadFeatureModules(path.join(__dirname, '../services'), 'service');
const serviceCache = {};
const services = new Proxy(serviceCache, {
  get(cache, feature) {
    if (typeof feature !== 'string') return cache[feature];
    if (cache[feature]) return cache[feature];
    const Service = serviceClasses[feature];
    if (!Service) return undefined;
    const placeholder = {};
    cache[feature] = placeholder;
    const instance = new Service({
      persistence: repositories[feature],
      repositories,
      services,
      logger,
      eventBus,
    });
    if (typeof instance.execute === 'function' && Object.keys(instance).length === 1) {
      const callable = instance.execute.bind(instance);
      callable.execute = callable;
      cache[feature] = callable;
      return callable;
    }
    // Keep prototype methods (for example SeedService.run) while preserving the cached identity used by cyclic dependencies.
    Object.setPrototypeOf(placeholder, Object.getPrototypeOf(instance));
    Object.assign(placeholder, instance);
    return placeholder;
  },
});

module.exports = Object.freeze({ models, repositories, services, logger, eventBus });
