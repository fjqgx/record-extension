import { DBItem } from "../interface";

const DBName: string = 'record-extension';
const StoreName: string = 'record';

export class VideoSliceDB {
  protected db?: IDBDatabase;

  constructor() {}

  /**
   * 初始化数据库连接
   */
  init(): Promise<IDBDatabase> {
    return new Promise((resolve, reject) => {
      if (this.db) {
        resolve(this.db);
        return;
      }
      
      const request = indexedDB.open(DBName, 1);
      
      request.onerror = () => {
        reject(new Error(`数据库打开失败: ${request.error}`));
      };
      
      request.onupgradeneeded = (event: IDBVersionChangeEvent) => {
        const db = (event.target as IDBOpenDBRequest).result;
        if (!db.objectStoreNames.contains(StoreName)) {
          const store = db.createObjectStore(StoreName, {
            keyPath: 'id',
            autoIncrement: true
          });
          store.createIndex('timestamp', 'timestamp', { unique: false });
          store.createIndex('type', 'type', { unique: false });
        }
      };

      request.onsuccess = (event) => {
        this.db = (event.target as IDBOpenDBRequest).result;
        resolve(this.db);
      };
    });
  }

  /**
   * 插入数据 - 修正后的版本
   */
  async insertData(blob: Blob, timestamp: number, type: string, coverBlob?: Blob): Promise<number> {
    const db = await this.init();
    
    return new Promise((resolve, reject) => {
      // 关键修正：使用 StoreName 而不是 DBName
      const transaction = db.transaction([StoreName], 'readwrite');
      const store = transaction.objectStore(StoreName);
      const record = { timestamp, blob, type, cover: coverBlob };
      const request = store.add(record);
      
      request.onsuccess = () => {
        resolve(request.result as number);
      };
      
      request.onerror = () => {
        reject(new Error(`插入失败: ${request.error?.message || '未知错误'}`));
      };

      // 添加事务错误处理
      transaction.onerror = () => {
        reject(new Error(`事务失败: ${transaction.error?.message || '未知错误'}`));
      };
    });
  }

  /**
   * 根据时间戳范围获取数据 - 修正后的版本
   */
  async getDataByTimestamp(timestamp: number): Promise<any> {
    const db = await this.init();
    
    return new Promise((resolve, reject) => {
      // 关键修正：使用 StoreName 而不是 DBName，使用 readonly 事务
      const transaction = db.transaction([StoreName], 'readonly');
      const store = transaction.objectStore(StoreName);
      const index = store.index('timestamp');
      
      const range = IDBKeyRange.only(timestamp);
      const request = index.getAll(range);
      
      request.onsuccess = () => {
        const results = request.result;
        if (results && results.length > 0) {
          resolve(results[0]); // 返回第一个匹配项
        } else {
          reject(new Error('未找到匹配的数据'));
        }
      };
      
      request.onerror = () => {
        reject(new Error(`查询失败: ${request.error?.message || '未知错误'}`));
      };
    });
  }

  /**
   * 获取所有数据
   */
  getAllData(): Promise<DBItem[]> {
    return new Promise((resolve, reject) => {
      this.init().then((db: IDBDatabase) => {
        const transaction = db.transaction([StoreName], 'readonly');
        const store = transaction.objectStore(StoreName);
        
        const request = store.getAll();
        
        request.onsuccess = () => {
          resolve(request.result || []);
        };
        
        request.onerror = () => {
          reject(new Error(`获取全部数据失败: ${request.error?.message || '未知错误'}`));
        };

        // 添加事务错误处理
        transaction.onerror = () => {
          reject(new Error(`事务失败: ${transaction.error?.message || '未知错误'}`));
        };
      }).catch((err) => {
        reject(err);
      })
    });
  }

  /**
   * 根据ID删除单条数据
   */
  deleteDataById(id: number): Promise<boolean> {
    return new Promise((resolve, reject) => {
      this.init().then((db: IDBDatabase) => {
        const transaction = db.transaction([StoreName], 'readwrite');
        const store = transaction.objectStore(StoreName);
        
        // 尝试删除指定ID的数据
        const request = store.delete(id);
        
        request.onsuccess = () => {
          // 删除成功，但需要确认数据确实被删除了
          // console.log(`数据ID ${id} 删除成功`);
          resolve(true);
        };
        
        request.onerror = () => {
          reject(new Error(`删除失败: ${request.error?.message || '未知错误'}`));
        };

        transaction.onerror = () => {
          reject(new Error(`事务失败: ${transaction.error?.message || '未知错误'}`));
        };  
      }).catch((err) => {
        reject(err);
      })
    })
  }

  /**
   * 删除所有数据（清空整个对象存储）
   */
  deleteAllData(): Promise<boolean> {
    return new Promise((resolve, reject) => {
      this.init().then((db: IDBDatabase) => {
        const transaction = db.transaction([StoreName], 'readwrite');
        const store = transaction.objectStore(StoreName);
        
        // 清空整个对象存储
        const request = store.clear();
        
        request.onsuccess = () => {
          // console.log('所有数据删除成功');
          resolve(true);
        };
        
        request.onerror = () => {
          reject(new Error(`清空数据失败: ${request.error?.message || '未知错误'}`));
        };

        transaction.onerror = () => {
          reject(new Error(`事务失败: ${transaction.error?.message || '未知错误'}`));
        };
      }).catch((err) => {
        reject(err);
      })
    })
  }
  

  close() {
    if (this.db) {
      this.db.close();
      this.db = undefined;
    }
  }
}