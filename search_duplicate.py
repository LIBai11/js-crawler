import os
import json
import hashlib
import re
from simhash import Simhash, SimhashIndex
from pathlib import Path
import html
import shutil

from torch.jit.frontend import pretty_node_names
from tqdm import tqdm
import pickle

# 导入新的库
import jieba
import nltk
from bs4 import BeautifulSoup

import ssl
ssl._create_default_https_context = ssl._create_unverified_context
# --- 准备工作：下载NLTK数据 (只需运行一次) 以后执行注释掉 ---
# nltk.data.path.append("./nltk_data")  # 确保路径已添加
# 测试 punkt 分词器
try:
    # nltk.download('punkt')
    # nltk.download('punkt_tab')
    tokens = nltk.word_tokenize("Hello, world!")
    print("数据加载成功")
except Exception as e:
    print("数据加载失败", e)


# 新闻类文章停用词列表
STOP_WORDS = set([
    # 中文基础停用词
    '的', '是', '在', '我', '有', '和', '就', '不', '人', '都', '而', '及', '与', '为', '之', '以', '所', '去', '来',
    '什么', '那个', '一个', '我们', '你们', '他们', '自己', '一些', '这里', '那里', '这个', '这些', '那些',
    '也', '会', '要', '能', '可以', '已经', '正在', '如果', '因为', '所以', '但是', '然而', '虽然', '尽管',
    '通过', '根据', '按照', '由于', '关于', '对于', '至于', '除了', '包括', '或者', '以及', '还是',
    # 英文停用词
    'a', 'an', 'the', 'in', 'on', 'at', 'for', 'to', 'of', 'and', 'or', 'but', 'is', 'are', 'was', 'were',
    'it', 'he', 'she', 'they', 'you', 'i', 'this', 'that', 'these', 'those', 'about', 'as', 'by', 'from',
    'how', 'what', 'when', 'where', 'which', 'who', 'will', 'with', 'can', 'could', 'may', 'might',
    # 新闻类常见停用词
    '记者', '本报', '新华社', '中新网', '据悉', '获悉', '了解', '介绍', '表示', '指出', '强调', '认为',
    '日前', '昨日', '今日', '明日', '近日', '目前', '当前', '此前', '此后', '同时', '另外', '此外',
    '人民日报', '光明日报', '经济日报', '工人日报', '导读', '版面', '编辑', '责编',
    # HTML标签和格式相关
    'html', 'div', 'span', 'class', 'style', 'nbsp', 'amp', 'lt', 'gt',
    # 数字和符号
    '年', '月', '日', '时', '分', '秒', '第', '版', '页'
])


def main(json_dir, index_dir):
    os.makedirs(index_dir, exist_ok=True)

    # 获取所有报纸目录
    newspaper_dirs = get_all_newspaper_directories(json_dir)
    print(f'找到以下报纸目录: {len(newspaper_dirs)} 个')
    
    # for newspaper_dir in newspaper_dirs[:5]:  # 显示前5个
    #     print(f'  - {newspaper_dir}')
    
    # 检查所有目录的JSON文件
    for newspaper_dir in newspaper_dirs:
        check_json_files(newspaper_dir)

    # 找到人民日报目录作为基准索引
    base_index_dir = None
    other_dirs = []
    
    for newspaper_dir in newspaper_dirs:
        if '人民日报' in newspaper_dir:
            base_index_dir = newspaper_dir
        else:
            other_dirs.append(newspaper_dir)
    
    if base_index_dir is None:
        raise ValueError("未找到人民日报目录，请检查目录结构")
    
    print(f'使用 {base_index_dir} 作为基准索引')
    
    # 先处理人民日报，建立基准索引，并标记文章
    base_hash_index = build_base_index_and_mark(base_index_dir, index_dir)
    
    # 使用基准索引对其他目录进行去重标记
    print(f'开始处理其他 {len(other_dirs)} 个报纸目录...')
    for newspaper_dir in other_dirs:
        process_directory_and_mark_duplicates(newspaper_dir, base_hash_index)


def check_json_files(newspaper_dir):
    """检查报纸目录下所有JSON文件的有效性"""
    json_files = list(Path(newspaper_dir).rglob('**/*.json'))
    total_files = len(json_files)
    if total_files == 0:
        print(f"警告: {newspaper_dir} 目录下没有找到JSON文件")
        return
    
    # 检查 json 的有效性
    error_files = []
    for filepath in json_files:
        try:
            with open(filepath, 'r', encoding='utf-8') as f:
                json.load(f)
        except Exception:
            error_files.append(filepath)

    if error_files:
        print(f"警告: {newspaper_dir} 发现 {len(error_files)} 个损坏的JSON文件，将跳过这些文件:")
        for error_file in error_files[:5]:  # 只显示前5个
            print(f"  - {error_file}")
        if len(error_files) > 5:
            print(f"  ... 还有 {len(error_files) - 5} 个损坏文件")
        print(f"继续处理其他有效文件...")


def build_base_index_and_mark(newspaper_dir, index_dir):
    """建立基准索引（人民日报）并标记文章"""
    json_files = list(Path(newspaper_dir).rglob('**/*.json'))
    total_files = len(json_files)

    print(f"{newspaper_dir} 找到 {total_files} 个JSON文件，建立基准索引并标记文章...")

    # 初始化基准索引
    index_file = os.path.join(index_dir, 'base_index_rmrb.pkl')
    hash_index = SimhashIndex([], k=3)

    processed_articles = 0
    marked_articles = 0

    for filepath in tqdm(json_files, desc=f"处理人民日报"):
        try:
            with open(filepath, 'r', encoding='utf-8') as f:
                article = json.load(f)

            # 获取文章内容
            content = article.get('content', '')
            title = article.get('title', '')
            text = f"{title} {content}"

            modified = False
            if not text or not text.strip():
                article['is_duplicate'] = True
                article['duplicate_source'] = 'empty_content'
                modified = True
            else:
                try:
                    features = get_features(text, 'news')
                    if not features:
                        article['is_duplicate'] = False
                        article['duplicate_source'] = 'rmrb_base'
                        modified = True
                    else:
                        simhash = Simhash(features, f=64)
                        hash_id = str(filepath)
                        hash_index.add(hash_id, simhash)
                        processed_articles += 1
                        
                        # 标记为基准文章
                        article['is_duplicate'] = False
                        article['duplicate_source'] = 'rmrb_base'
                        modified = True
                        
                except Exception as e:
                    print(f"处理文件 {filepath} 时出错: {str(e)}")
                    article['is_duplicate'] = False
                    article['duplicate_source'] = 'rmrb_base'
                    modified = True
            
            # 保存标记后的文章
            if modified:
                with open(filepath, 'w', encoding='utf-8') as f:
                    json.dump(article, f, ensure_ascii=False, indent=2)
                marked_articles += 1
                
        except (json.JSONDecodeError, UnicodeDecodeError) as e:
            print(f"跳过损坏的JSON文件 {filepath}: {str(e)}")
            continue
        except Exception as e:
            print(f"读取文件 {filepath} 时出错: {str(e)}")
            continue

    print(f"保存基准索引到 {index_file}...")
    with open(index_file, 'wb') as f:
        pickle.dump(hash_index, f)

    print(f"人民日报处理完成，建立索引: {processed_articles} 篇，标记文章: {marked_articles} 篇")
    return hash_index


def process_directory_and_mark_duplicates(newspaper_dir, base_hash_index):
    """使用基准索引进行去重标记"""
    json_files = list(Path(newspaper_dir).rglob('**/*.json'))
    total_files = len(json_files)
    
    if total_files == 0:
        print(f"跳过 {newspaper_dir}，没有找到JSON文件")
        return

    print(f"{newspaper_dir} 找到 {total_files} 个JSON文件，开始去重标记...")

    processed_articles = 0
    duplicates_found = 0
    marked_articles = 0
    newspaper_name = os.path.basename(newspaper_dir)

    for filepath in tqdm(json_files, desc=f"处理 {newspaper_name}"):
        try:
            with open(filepath, 'r', encoding='utf-8') as f:
                article = json.load(f)

            # 获取文章内容
            content = article.get('content', '')
            title = article.get('title', '')
            text = f"{title} {content}"

            processed_articles += 1
            modified = False

            if not text or not text.strip():
                article['is_duplicate'] = True
                article['duplicate_source'] = 'empty_content'
                duplicates_found += 1
                modified = True
            else:
                try:
                    features = get_features(text, 'news')
                    if not features:
                        article['is_duplicate'] = False
                        article['duplicate_source'] = 'unique'
                        modified = True
                    else:
                        simhash = Simhash(features, f=64)
                        duplicates = base_hash_index.get_near_dups(simhash)

                        if duplicates:
                            article['is_duplicate'] = True
                            article['duplicate_source'] = 'similar_to_rmrb'
                            duplicates_found += 1
                            modified = True
                        else:
                            article['is_duplicate'] = False
                            article['duplicate_source'] = 'unique'
                            modified = True
                except Exception as e:
                    print(f"处理文件 {filepath} 特征提取时出错: {str(e)}")
                    article['is_duplicate'] = False
                    article['duplicate_source'] = 'unique'
                    modified = True

            # 保存标记后的文章
            if modified:
                with open(filepath, 'w', encoding='utf-8') as f:
                    json.dump(article, f, ensure_ascii=False, indent=2)
                marked_articles += 1
                    
        except (json.JSONDecodeError, UnicodeDecodeError) as e:
            print(f"跳过损坏的JSON文件 {filepath}: {str(e)}")
            continue
        except Exception as e:
            print(f"处理文件 {filepath} 时出错: {str(e)}")
            continue

    print(f"{newspaper_name} 处理完成，总文章: {processed_articles}，重复: {duplicates_found} ({duplicates_found/max(1,processed_articles)*100:.1f}%)，标记文章: {marked_articles}")


def preprocess_text_for_dedup(text):
    """
    预处理HTML文本用于去重对比：
    1. 移除style、script等标签及其内容
    2. 保留img和table标签但用占位符替代
    3. 块级标签替换为换行符
    4. 清理其他HTML标签
    """
    if not text:
        return ''
    
    try:
        soup = BeautifulSoup(text, 'html.parser')
        
        # 1. 移除style、script等标签及其内容
        for tag in soup(['style', 'script', 'meta', 'link', 'head']):
            tag.decompose()
        
        # 2. 保护img标签，用占位符替代
        img_placeholders = {}
        img_counter = 0
        for img in soup.find_all('img'):
            img_counter += 1
            placeholder = f'__IMG_PLACEHOLDER_{img_counter}__'
            img_placeholders[placeholder] = str(img)
            img.replace_with(placeholder)
        
        # 3. 保护table标签，用占位符替代  
        table_placeholders = {}
        table_counter = 0
        for table in soup.find_all('table'):
            table_counter += 1
            placeholder = f'__TABLE_PLACEHOLDER_{table_counter}__'
            table_placeholders[placeholder] = str(table)
            table.replace_with(placeholder)
        
        # 4. 块级标签替换为换行符
        block_tags = ['div', 'p', 'h1', 'h2', 'h3', 'h4', 'h5', 'h6', 'br', 'hr', 
                     'article', 'section', 'header', 'footer', 'nav', 'aside']
        for tag_name in block_tags:
            for tag in soup.find_all(tag_name):
                tag.replace_with('\n' + tag.get_text() + '\n')
        
        # 5. 获取清理后的文本
        clean_text = soup.get_text()
        
        # 6. 清理HTML实体
        clean_text = html.unescape(clean_text)
        
        # 7. 标准化空白和换行
        clean_text = re.sub(r'\n+', '\n', clean_text)
        clean_text = re.sub(r'[ \t]+', ' ', clean_text)
        clean_text = clean_text.strip()
        
        return clean_text, img_placeholders, table_placeholders
        
    except Exception as e:
        print(f"HTML预处理出错: {str(e)}")
        # 降级处理：简单移除HTML标签
        clean_text = re.sub(r'<[^>]*?>', ' ', str(text))
        clean_text = html.unescape(clean_text)
        clean_text = ' '.join(clean_text.split())
        return clean_text, {}, {}

def restore_placeholders(text, img_placeholders, table_placeholders):
    """
    将占位符还原为实际的HTML标签
    """
    for placeholder, original in img_placeholders.items():
        text = text.replace(placeholder, original)
    for placeholder, original in table_placeholders.items():
        text = text.replace(placeholder, original)
    return text


def get_features(text, content_type='news'):
    """
    针对新闻文章提取文本特征
    """
    if not text:
        return []
        
    # 预处理HTML文本（仅用于特征提取，不保存占位符）
    clean_text, _, _ = preprocess_text_for_dedup(text)
    if not clean_text:
        return []

    # 对于新闻文章，使用jieba分词
    words = jieba.cut(clean_text, cut_all=True)  # 全模式分词，召回率更高

    # 过滤停用词和过短的词
    features = [word.strip() for word in words if word.strip() and word.strip() not in STOP_WORDS and len(word.strip()) > 1]

    return features


def get_all_newspaper_directories(articles_dir):
    """获取所有报纸目录路径，新结构：demp/articles/报纸名/日期/*.json"""
    newspaper_dirs = []
    
    try:
        # 直接遍历 articles_dir 下的所有目录，这些就是报纸目录
        for item in os.listdir(articles_dir):
            if item.startswith('.') or item.startswith('__'):
                continue
                
            newspaper_path = os.path.join(articles_dir, item)
            if os.path.isdir(newspaper_path):
                newspaper_dirs.append(newspaper_path)
                
    except PermissionError as e:
        print(f"无权限访问目录: {articles_dir}")
        print(f"错误: {e}")
        
    return sorted(newspaper_dirs)


if __name__ == "__main__":
    # 使用实际的目录路径
    main(
        json_dir='demp/articles',  # 包含各省份和报纸的根目录
        index_dir='demp/index'     # 存放索引文件的目录
    )

    # text = '1 . 已知a是整数，则不等式$a \\leq 3$的正整数解有______个，负整数解有______个，非负整数解有______个．'
    # print(preprocess_text(text))
