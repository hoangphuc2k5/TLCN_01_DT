// This entry point always owns a separate loopback-only mongod. It never reads MONGO_DB_URL.
const path = require('node:path');
const fs = require('node:fs/promises');
const net = require('node:net');

const assertPortFree=port=>new Promise((resolve,reject)=>{
  if(!port)return resolve();
  const server=net.createServer();server.once('error',()=>reject(new Error(`Demo port ${port} is already in use`)));
  server.listen(port,'127.0.0.1',()=>server.close(resolve));
});
async function startDemoFixture(options={}) {
  if(process.env.NODE_ENV==='production'||process.env.VERCEL)throw new Error('Local demo must not run in production or Vercel');
  const port=options.port??Number(process.env.DEMO_PORT||8093),mongoPort=options.mongoPort??27028;
  if(!Number.isInteger(port)||port<0||port>65535||!Number.isInteger(mongoPort)||mongoPort<0||mongoPort>65535)throw new Error('Invalid demo port');
  const studentsPerClass=options.studentsPerClass??30;
  if(!Number.isInteger(studentsPerClass)||studentsPerClass<2||studentsPerClass>100)throw new Error('studentsPerClass must be between 2 and 100');
  await assertPortFree(port);await assertPortFree(mongoPort);
  const dataDir=path.resolve(options.dataDir||path.join(__dirname,'../.demo-data/comprehensive-v2'));
  await fs.mkdir(path.join(dataDir,'mongodb'),{recursive:true});await fs.mkdir(path.join(dataDir,'files'),{recursive:true});
  Object.assign(process.env,{
    NODE_ENV:'test',ALLOW_PASSWORD_LOGIN:'true',AUTH_GMAIL_ONLY:'false',
    JWT_SECRET:'local-comprehensive-demo-only-not-for-production',AUTH_MFA_ENCRYPTION_KEY:'15'.repeat(32),PAYMENT_CONFIG_ENCRYPTION_KEY:'26'.repeat(32),
    GOOGLE_CLIENT_ID:'',ENTERPRISE_SSO_SECRET:'',GMAIL_USER:'',GMAIL_APP_PASSWORD:'',SMS_GATEWAY_URL:'',ZALO_GATEWAY_URL:'',PUSH_GATEWAY_URL:'',
    FILE_STORAGE_DRIVER:'local',FILE_LOCAL_ROOT:path.join(dataDir,'files'),FILE_MAX_BYTES:'10485760',FILE_DEFAULT_QUOTA_BYTES:'5368709120',
    FRONTEND_URL:'http://127.0.0.1:5175',PAYMENT_MOCK_SECRET:'local-demo-mock-transactions-only',
    VNPAY_RETURN_URL:'http://127.0.0.1:5175/payments/vnpay-return',VNPAY_URL:'https://sandbox.vnpayment.vn/paymentv2/vpcpay.html',
  });
  const mongoose=require('mongoose'),{MongoMemoryReplSet}=require('mongodb-memory-server');
  const container=require('../src/config/container');
  const {seedDataset,exportDataset}=require('./demo-data');
  let mongo,server,gateway;
  const ownedListeners=[];
  const close=async()=>{
    for(const [name,listener] of ownedListeners)container.eventBus.removeListener(name,listener);
    gateway?.close();if(server?.listening)await new Promise(resolve=>server.close(resolve));
    await mongoose.disconnect();if(mongo)await mongo.stop({doCleanup:false,force:false});
  };
  try {
    console.log(`Starting persistent local DEMO database in ${dataDir}`);
    mongo=await MongoMemoryReplSet.create({instanceOpts:[{port:mongoPort||undefined,dbPath:path.join(dataDir,'mongodb')}],replSet:{count:1,name:'edumoetDemo',storageEngine:'wiredTiger',ip:'127.0.0.1'},binary:{downloadDir:path.resolve(__dirname,'../node_modules/.cache/mongodb-memory-server')}});
    await mongoose.connect(mongo.getUri('edumoet_demo'));
    await Promise.all(Object.values(container.models).map(model=>model.init()));
    const marker=path.join(dataDir,'manifest.json');let manifest;
    try{manifest=JSON.parse(await fs.readFile(marker,'utf8'));}catch(error){if(error.code!=='ENOENT')throw error;}
    if(manifest){
      if(!await container.models.user.exists({email:'superadmin@demo.invalid'}))throw new Error('Demo manifest/database do not match. Use a new DEMO data directory.');
      console.log('Reusing existing DEMO data and user changes');
    } else {
      if(await container.models.user.countDocuments())throw new Error('Incomplete seed found. Use a new demo data directory; existing data was preserved.');
      manifest=await seedDataset(container,{studentsPerClass,password:options.password});
      await exportDataset(container,manifest,path.join(dataDir,'exports'));
      await fs.writeFile(marker,JSON.stringify(manifest,null,2));
      console.log(`DEMO verified: ${manifest.collections} collections, ${manifest.totalDocuments} documents`);
    }
    await container.services['role-permission-cache'].reload();
    const previousListeners=new Map(container.eventBus.eventNames().map(name=>[name,new Set(container.eventBus.listeners(name))]));
    require('../src/config/events/register-listeners.config')();
    for(const name of container.eventBus.eventNames())for(const listener of container.eventBus.listeners(name))if(!previousListeners.get(name)?.has(listener))ownedListeners.push([name,listener]);
    server=require('node:http').createServer(require('../src/app'));
    gateway=require('../src/config/realtime/realtime.config').attachMessageGateway(server);
    await new Promise((resolve,reject)=>{server.once('error',reject);server.listen(port,'127.0.0.1',resolve);});
    console.log(`DEMO API ready on http://127.0.0.1:${server.address().port}`);
    return {server,mongo,manifest,dataDir,container,close,uri:mongo.getUri('edumoet_demo')};
  }catch(error){await close();throw error;}
}
if(require.main===module){
  let fixture;
  startDemoFixture().then(value=>{fixture=value;}).catch(error=>{console.error(error);process.exitCode=1;});
  for(const signal of ['SIGINT','SIGTERM'])process.once(signal,()=>{if(fixture)fixture.close().then(()=>process.exit(0));});
}
module.exports={startDemoFixture};
