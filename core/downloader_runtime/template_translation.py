"""Translate per-row lead-copy without changing the shared saved template."""
import hashlib
import json
import os
import subprocess
import sys
import tempfile
from pathlib import Path


LANGUAGE_CODES = {
    '英语': 'en',
    '中文（普通话）': 'zh',
    '粤语': 'yue',
    '法语': 'fr',
    '西班牙语': 'es',
    '葡萄牙语': 'pt',
    '德语': 'de',
    '意大利语': 'it',
    '荷兰语': 'nl',
    '阿拉伯语': 'ar',
    '日语': 'ja',
    '韩语': 'ko',
    '印地语': 'hi',
    '印度尼西亚语': 'id',
    '越南语': 'vi',
    '泰语': 'th',
    '菲律宾语': 'fil',
    '俄语': 'ru',
    '简体中文': 'zh-Hans',
    '繁体中文': 'zh-Hant',
    '土耳其语': 'tr',
    '波兰语': 'pl',
    '瑞典语': 'sv',
    '乌克兰语': 'uk',
    '希腊语': 'el',
    '希伯来语': 'he',
    '捷克语': 'cs',
    '罗马尼亚语': 'ro',
    '丹麦语': 'da',
    '芬兰语': 'fi',
    '匈牙利语': 'hu',
    '挪威语（博克马尔语）': 'no',
    '新挪威语': 'nn',
    '马来语': 'ms',
    '泰米尔语': 'ta',
    '泰卢固语': 'te',
    '乌尔都语': 'ur',
    '波斯语': 'fa',
    '孟加拉语': 'bn',
    '旁遮普语': 'pa',
    '马拉地语': 'mr',
    '古吉拉特语': 'gu',
    '卡纳达语': 'kn',
    '马拉雅拉姆语': 'ml',
    '僧伽罗语': 'si',
    '尼泊尔语': 'ne',
    '阿萨姆语': 'as',
    '梵语': 'sa',
    '缅甸语': 'my',
    '高棉语': 'km',
    '老挝语': 'lo',
    '藏语': 'bo',
    '格鲁吉亚语': 'ka',
    '亚美尼亚语': 'hy',
    '阿塞拜疆语': 'az',
    '哈萨克语': 'kk',
    '乌兹别克语': 'uz',
    '蒙古语': 'mn',
    '塔吉克语': 'tg',
    '土库曼语': 'tk',
    '鞑靼语': 'tt',
    '巴什基尔语': 'ba',
    '白俄罗斯语': 'be',
    '保加利亚语': 'bg',
    '塞尔维亚语': 'sr',
    '克罗地亚语': 'hr',
    '波斯尼亚语': 'bs',
    '斯洛文尼亚语': 'sl',
    '斯洛伐克语': 'sk',
    '立陶宛语': 'lt',
    '拉脱维亚语': 'lv',
    '爱沙尼亚语': 'et',
    '马其顿语': 'mk',
    '阿尔巴尼亚语': 'sq',
    '加泰罗尼亚语': 'ca',
    '加利西亚语': 'gl',
    '巴斯克语': 'eu',
    '威尔士语': 'cy',
    '冰岛语': 'is',
    '法罗语': 'fo',
    '马耳他语': 'mt',
    '卢森堡语': 'lb',
    '布列塔尼语': 'br',
    '奥克语': 'oc',
    '拉丁语': 'la',
    '意第绪语': 'yi',
    '南非荷兰语': 'af',
    '斯瓦希里语': 'sw',
    '阿姆哈拉语': 'am',
    '豪萨语': 'ha',
    '约鲁巴语': 'yo',
    '索马里语': 'so',
    '绍纳语': 'sn',
    '林加拉语': 'ln',
    '马尔加什语': 'mg',
    '海地克里奥尔语': 'ht',
    '爪哇语': 'jw',
    '巽他语': 'su',
    '毛利语': 'mi',
    '夏威夷语': 'haw',
    '信德语': 'sd',
    '普什图语': 'ps',
}
LANGUAGE_ALIASES = {
    'en': '英语', 'english': '英语', '英文': '英语',
    'fr': '法语', 'french': '法语', 'es': '西班牙语', 'spanish': '西班牙语',
    'pt': '葡萄牙语', 'portuguese': '葡萄牙语', 'de': '德语', 'german': '德语',
    'it': '意大利语', 'italian': '意大利语', 'nl': '荷兰语', 'dutch': '荷兰语',
    'ar': '阿拉伯语', 'arabic': '阿拉伯语', 'ja': '日语', 'japanese': '日语',
    'ko': '韩语', 'korean': '韩语', 'hi': '印地语', 'hindi': '印地语',
    'id': '印度尼西亚语', 'indonesian': '印度尼西亚语', 'vi': '越南语',
    'vietnamese': '越南语', 'th': '泰语', 'thai': '泰语', 'fil': '菲律宾语',
    'filipino': '菲律宾语', 'tl': '菲律宾语', 'ru': '俄语', 'russian': '俄语',
    'zh': '中文（普通话）', 'chinese': '中文（普通话）', 'yue': '粤语',
    'cantonese': '粤语', 'zh-cn': '简体中文', 'zh-hans': '简体中文',
    'zh-tw': '繁体中文', 'zh-hant': '繁体中文',
    'ht': '海地克里奥尔语', 'haitian': '海地克里奥尔语',
    'haitian creole': '海地克里奥尔语', 'kreyòl ayisyen': '海地克里奥尔语',
    '海地语': '海地克里奥尔语',
}
LANGUAGES = tuple(LANGUAGE_CODES)
DEFAULT_LANGUAGE = '英语'
CUSTOM_LANGUAGE_PREFIX = 'custom:'


def language_code_for_name(language):
    name = ' '.join(str(language or '').split())
    if not name:
        return ''
    if name in LANGUAGE_CODES:
        return LANGUAGE_CODES[name]
    alias = LANGUAGE_ALIASES.get(name.casefold())
    if alias:
        return LANGUAGE_CODES[alias]
    return CUSTOM_LANGUAGE_PREFIX + name.casefold()


def language_name_for_code(code):
    code = str(code or '').strip()
    name = next((label for label, value in LANGUAGE_CODES.items() if value == code), '')
    if name:
        return name
    if code.startswith(CUSTOM_LANGUAGE_PREFIX):
        return code[len(CUSTOM_LANGUAGE_PREFIX):]
    return ''


def translation_cache_key(target_language, request):
    encoded = json.dumps(
        {'targetLanguage': str(target_language), 'request': request},
        ensure_ascii=False, sort_keys=True, separators=(',', ':'),
    ).encode('utf-8')
    return hashlib.sha256(encoded).hexdigest()


def load_translation_cache(path):
    try:
        value = json.loads(Path(path).read_text(encoding='utf-8'))
        entries = value.get('translations', {}) if isinstance(value, dict) else {}
        return {key: row for key, row in entries.items()
                if isinstance(key, str) and isinstance(row, dict)}
    except (OSError, ValueError, TypeError):
        return {}


def save_translation_cache(path, cache):
    path = Path(path)
    path.parent.mkdir(parents=True, exist_ok=True)
    # Bound cache growth while keeping recently used languages available.
    entries = dict(list(cache.items())[-128:])
    temporary = None
    try:
        with tempfile.NamedTemporaryFile(
            mode='w', encoding='utf-8', dir=path.parent,
            delete=False, suffix='.tmp',
        ) as output:
            temporary = Path(output.name)
            json.dump({'version': 1, 'translations': entries}, output,
                      ensure_ascii=False, indent=2)
        os.replace(temporary, path)
    finally:
        if temporary is not None:
            temporary.unlink(missing_ok=True)


def _translation_runtime():
    executable = 'node.exe' if os.name == 'nt' else 'node'
    if getattr(sys, 'frozen', False):
        install_root = Path(os.environ.get('CLIPASSIST_ENGINE_DIR') or Path(sys.executable).resolve().parent / '剪辑助手内核')
        if sys.platform == 'darwin' and not os.environ.get('CLIPASSIST_ENGINE_DIR'):
            install_root = Path(sys.executable).resolve().parent.parent / 'Resources' / '剪辑助手内核'
        node = install_root / 'runtime' / 'node' / executable
        module = (install_root / 'Modules' / '剪辑助手' /
                  '剪辑界面' / 'src' / 'template-translation.mjs')
    else:
        core_root = Path(__file__).resolve().parents[1]
        node = core_root / 'editor_runtime' / 'node.exe'
        module = core_root / 'editor_runtime' / 'src' / 'template-translation.mjs'
    if not node.is_file() or not module.is_file():
        raise RuntimeError('找不到剪辑助手的翻译运行时，请先更新软件。')
    return node, module


def translate_template_copy(request, target_language, target_language_name=None):
    """Call the app's configured Gemini/Vertex/Antigravity translator."""
    target_language = str(target_language or '')
    target_language_name = str(target_language_name or language_name_for_code(target_language)).strip()
    if not target_language_name or target_language == 'en':
        raise ValueError('目标语种无效。')
    node, module = _translation_runtime()
    module_url = json.dumps(module.as_uri(), ensure_ascii=False)
    runner = f'''import {{ readFileSync }} from "node:fs";
const input = JSON.parse(readFileSync(0, "utf8"));
const {{ translateLeadTemplate }} = await import({module_url});
try {{
  const result = await translateLeadTemplate(input);
  process.stdout.write(JSON.stringify(result));
}} catch (error) {{
  process.stderr.write(String(error?.message || error || "翻译失败"));
  process.exitCode = 1;
}}
'''
    payload = {'lines': request, 'targetLanguage': target_language,
               'targetLanguageName': target_language_name}
    try:
        result = subprocess.run(
            [str(node), '--input-type=module', '--eval', runner],
            input=json.dumps(payload, ensure_ascii=False),
            capture_output=True, text=True, encoding='utf-8', errors='replace',
            cwd=str(module.parent), timeout=180,
            creationflags=getattr(subprocess, 'CREATE_NO_WINDOW', 0),
        )
    except subprocess.TimeoutExpired as exc:
        raise RuntimeError('翻译等待超过 3 分钟，未启动下载。请检查网络后重试。') from exc
    except OSError as exc:
        raise RuntimeError(f'无法启动翻译服务：{exc}') from exc
    if result.returncode:
        detail = (result.stderr or '').strip()
        raise RuntimeError(detail[:500] if detail else '翻译服务调用失败，请检查翻译设置和网络。')
    try:
        value = json.loads(result.stdout)
    except (ValueError, TypeError) as exc:
        raise RuntimeError('翻译服务返回的数据无法读取，请重试。') from exc
    if not isinstance(value, dict) or not isinstance(value.get('lines'), list):
        raise RuntimeError('翻译服务返回的数据不完整，请重试。')
    return value
