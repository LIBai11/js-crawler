/**
 * 报纸省市位置映射工具
 */

// 基于报纸名称的省市映射
const NEWSPAPER_LOCATION_MAP = {
  '人民日报': { province: '0_全国', city: '0_全国' },
  '光明日报': { province: '0_全国', city: '0_全国' },
  // 直辖市
  '天津日报': { province: '天津', city: '天津' },
  '北京日报': { province: '北京', city: '北京' },
  '上海日报': { province: '上海', city: '上海' },
  '重庆日报': { province: '重庆', city: '重庆' },
  
  // 省会城市主要报纸
  '广州日报': { province: '广东', city: '广州' },
  '羊城晚报': { province: '广东', city: '广州' },
  '南方日报': { province: '广东', city: '广州' },
  '南方都市报': { province: '广东', city: '广州' },
  
  '湖南日报': { province: '湖南', city: '长沙' },
  '三湘都市报': { province: '湖南', city: '长沙' },
  
  '湖北日报': { province: '湖北', city: '武汉' },
  '楚天都市报': { province: '湖北', city: '武汉' },
  
  '河北日报': { province: '河北', city: '石家庄' },
  '燕赵都市报': { province: '河北', city: '石家庄' },
  
  '山东商报': { province: '山东', city: '济南' },
  '齐鲁晚报': { province: '山东', city: '济南' },
  
  '河南日报': { province: '河南', city: '郑州' },
  '大河报': { province: '河南', city: '郑州' },
  
  '江苏日报': { province: '江苏', city: '南京' },
  '扬子晚报': { province: '江苏', city: '南京' },
  
  '浙江日报': { province: '浙江', city: '杭州' },
  '都市快报': { province: '浙江', city: '杭州' },
  
  '安徽日报': { province: '安徽', city: '合肥' },
  '新安晚报': { province: '安徽', city: '合肥' },
  
  '福建日报': { province: '福建', city: '福州' },
  '海峡都市报': { province: '福建', city: '福州' },
  
  '江西日报': { province: '江西', city: '南昌' },
  '江南都市报': { province: '江西', city: '南昌' },
  
  '辽宁日报': { province: '辽宁', city: '沈阳' },
  '沈阳晚报': { province: '辽宁', city: '沈阳' },
  
  '黑龙江日报': { province: '黑龙江', city: '哈尔滨' },
  '生活报': { province: '黑龙江', city: '哈尔滨' },
  
  '吉林日报': { province: '吉林', city: '长春' },
  '城市晚报': { province: '吉林', city: '长春' },
  
  '四川日报': { province: '四川', city: '成都' },
  '成都商报': { province: '四川', city: '成都' },
  
  '云南日报': { province: '云南', city: '昆明' },
  '春城晚报': { province: '云南', city: '昆明' },
  
  '贵州日报': { province: '贵州', city: '贵阳' },
  '贵阳晚报': { province: '贵州', city: '贵阳' },
  
  '陕西日报': { province: '陕西', city: '西安' },
  '华商报': { province: '陕西', city: '西安' },
  
  '山西日报': { province: '山西', city: '太原' },
  '山西晚报': { province: '山西', city: '太原' },
  
  '内蒙古日报': { province: '内蒙古', city: '呼和浩特' },
  '北方新报': { province: '内蒙古', city: '呼和浩特' },
  
  '新疆日报': { province: '新疆', city: '乌鲁木齐' },
  '都市消费晨报': { province: '新疆', city: '乌鲁木齐' },
  
  '西藏日报': { province: '西藏', city: '拉萨' },
  
  '宁夏日报': { province: '宁夏', city: '银川' },
  
  '青海日报': { province: '青海', city: '西宁' },
  
  '甘肃日报': { province: '甘肃', city: '兰州' },
  '兰州晚报': { province: '甘肃', city: '兰州' },
  
  '海南日报': { province: '海南', city: '海口' },
  '南国都市报': { province: '海南', city: '海口' },
  
  '广西日报': { province: '广西', city: '南宁' },
  '南国早报': { province: '广西', city: '南宁' },
  
  // 港澳台
  '香港商报': { province: '香港', city: '香港' },
  '澳门日报': { province: '澳门', city: '澳门' },
  '联合报': { province: '台湾', city: '台北' },
  '中国时报': { province: '台湾', city: '台北' },
  '潇湘晨报': { province: '湖南', city: '长沙' },
  '新华日报': { province: '江苏', city: '江苏' },
  '江南时报': { province: '江苏', city: '江苏' },
  '江苏经济报': { province: '江苏', city: '江苏' },
  '现代快报': { province: '江苏', city: '江苏' },
};

// 基于报纸名称关键词的智能匹配
const LOCATION_KEYWORDS = {
  '北京': { province: '北京', city: '北京' },
  '天津': { province: '天津', city: '天津' },
  '上海': { province: '上海', city: '上海' },
  '重庆': { province: '重庆', city: '重庆' },
  
  '广州': { province: '广东', city: '广州' },
  '深圳': { province: '广东', city: '深圳' },
  '珠海': { province: '广东', city: '珠海' },
  '佛山': { province: '广东', city: '佛山' },
  '东莞': { province: '广东', city: '东莞' },
  '中山': { province: '广东', city: '中山' },
  
  '武汉': { province: '湖北', city: '武汉' },
  '襄阳': { province: '湖北', city: '襄阳' },
  '宜昌': { province: '湖北', city: '宜昌' },
  
  '长沙': { province: '湖南', city: '长沙' },
  '株洲': { province: '湖南', city: '株洲' },
  '湘潭': { province: '湖南', city: '湘潭' },
  
  '石家庄': { province: '河北', city: '石家庄' },
  '唐山': { province: '河北', city: '唐山' },
  '秦皇岛': { province: '河北', city: '秦皇岛' },
  
  '济南': { province: '山东', city: '济南' },
  '青岛': { province: '山东', city: '青岛' },
  '烟台': { province: '山东', city: '烟台' },
  '威海': { province: '山东', city: '威海' },
  
  '郑州': { province: '河南', city: '郑州' },
  '洛阳': { province: '河南', city: '洛阳' },
  '开封': { province: '河南', city: '开封' },
  
  '南京': { province: '江苏', city: '南京' },
  '苏州': { province: '江苏', city: '苏州' },
  '无锡': { province: '江苏', city: '无锡' },
  '常州': { province: '江苏', city: '常州' },
  
  '杭州': { province: '浙江', city: '杭州' },
  '宁波': { province: '浙江', city: '宁波' },
  '温州': { province: '浙江', city: '温州' },
  
  '合肥': { province: '安徽', city: '合肥' },
  '芜湖': { province: '安徽', city: '芜湖' },
  
  '福州': { province: '福建', city: '福州' },
  '厦门': { province: '福建', city: '厦门' },
  '泉州': { province: '福建', city: '泉州' },
  
  '南昌': { province: '江西', city: '南昌' },
  '九江': { province: '江西', city: '九江' },
  
  '沈阳': { province: '辽宁', city: '沈阳' },
  '大连': { province: '辽宁', city: '大连' },
  '鞍山': { province: '辽宁', city: '鞍山' },
  
  '哈尔滨': { province: '黑龙江', city: '哈尔滨' },
  '齐齐哈尔': { province: '黑龙江', city: '齐齐哈尔' },
  '大庆': { province: '黑龙江', city: '大庆' },
  
  '长春': { province: '吉林', city: '长春' },
  '吉林': { province: '吉林', city: '吉林' },
  
  '成都': { province: '四川', city: '成都' },
  '绵阳': { province: '四川', city: '绵阳' },
  
  '昆明': { province: '云南', city: '昆明' },
  '大理': { province: '云南', city: '大理' },
  
  '贵阳': { province: '贵州', city: '贵阳' },
  '遵义': { province: '贵州', city: '遵义' },
  
  '西安': { province: '陕西', city: '西安' },
  '宝鸡': { province: '陕西', city: '宝鸡' },
  
  '太原': { province: '山西', city: '太原' },
  '大同': { province: '山西', city: '大同' },
  
  '呼和浩特': { province: '内蒙古', city: '呼和浩特' },
  '包头': { province: '内蒙古', city: '包头' },
  
  '乌鲁木齐': { province: '新疆', city: '乌鲁木齐' },
  
  '拉萨': { province: '西藏', city: '拉萨' },
  
  '银川': { province: '宁夏', city: '银川' },
  
  '西宁': { province: '青海', city: '西宁' },
  
  '兰州': { province: '甘肃', city: '兰州' },
  
  '海口': { province: '海南', city: '海口' },
  '三亚': { province: '海南', city: '三亚' },
  
  '南宁': { province: '广西', city: '南宁' },
  '柳州': { province: '广西', city: '柳州' },
  
  '香港': { province: '香港', city: '香港' },
  '澳门': { province: '澳门', city: '澳门' },
  '台北': { province: '台湾', city: '台北' },
  '黑龙江': { province: '黑龙江', city: '黑龙江' },
};

export class NewspaperLocationMapper {
  /**
   * 根据报纸名称获取省市信息
   * @param {string} newspaperName 报纸名称
   * @returns {Object} {province: string, city: string}
   */
  static getLocation(newspaperName) {
    // 首先检查精确匹配
    if (NEWSPAPER_LOCATION_MAP[newspaperName]) {
      return NEWSPAPER_LOCATION_MAP[newspaperName];
    }
    
    // 然后基于关键词智能匹配
    for (const [keyword, location] of Object.entries(LOCATION_KEYWORDS)) {
      if (newspaperName.includes(keyword)) {
        return location;
      }
    }
    
    // 如果都没匹配到，返回默认的"其他"分类
    return { province: '其他', city: '其他' };
  }
  
  /**
   * 批量获取多个报纸的位置信息
   * @param {Array<string>} newspaperNames 报纸名称数组
   * @returns {Map<string, Object>} 报纸名称到位置信息的映射
   */
  static getBatchLocations(newspaperNames) {
    const locationMap = new Map();
    
    for (const name of newspaperNames) {
      locationMap.set(name, this.getLocation(name));
    }
    
    return locationMap;
  }
  
  /**
   * 添加自定义映射
   * @param {string} newspaperName 报纸名称
   * @param {string} province 省份
   * @param {string} city 城市
   */
  static addCustomMapping(newspaperName, province, city) {
    NEWSPAPER_LOCATION_MAP[newspaperName] = { province, city };
  }
  
  /**
   * 获取所有支持的报纸列表
   * @returns {Array<string>} 报纸名称列表
   */
  static getSupportedNewspapers() {
    return Object.keys(NEWSPAPER_LOCATION_MAP);
  }
  
  /**
   * 获取统计信息
   * @param {Array<string>} newspaperNames 报纸名称数组
   * @returns {Object} 统计信息
   */
  static getLocationStats(newspaperNames) {
    const locationMap = this.getBatchLocations(newspaperNames);
    const provinceStats = new Map();
    const cityStats = new Map();
    
    for (const [name, location] of locationMap) {
      const province = location.province;
      const city = location.city;
      
      provinceStats.set(province, (provinceStats.get(province) || 0) + 1);
      cityStats.set(city, (cityStats.get(city) || 0) + 1);
    }
    
    return {
      totalNewspapers: newspaperNames.length,
      provinces: Object.fromEntries(provinceStats),
      cities: Object.fromEntries(cityStats),
      mappedCount: newspaperNames.filter(name => this.getLocation(name).province !== '其他').length,
      unmappedCount: newspaperNames.filter(name => this.getLocation(name).province === '其他').length
    };
  }
}