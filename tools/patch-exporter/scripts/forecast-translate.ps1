# Optional local DeepL adapter. Accepts only text on stdin. The key stays in this process.
$ErrorActionPreference = 'Stop'
try {
  $key = $env:DEEPL_AUTH_KEY
  if (!$key) { exit 1 }
  $url = if ($key.EndsWith(':fx')) { 'https://api-free.deepl.com/v2/translate' } else { 'https://api.deepl.com/v2/translate' }
  [Console]::InputEncoding = [Text.Encoding]::UTF8
  [Console]::OutputEncoding = [Text.UTF8Encoding]::new($false)
  $texts = [Console]::In.ReadToEnd() | ConvertFrom-Json
  $body = @{ text = @($texts); source_lang = 'ZH'; target_lang = 'EN-US'; context = 'Tower of Fantasy video game boss names and combat mechanics.' } | ConvertTo-Json -Compress
  $result = Invoke-RestMethod -Uri $url -Method Post -Headers @{Authorization = "DeepL-Auth-Key $key"} -ContentType 'application/json; charset=utf-8' -Body ([Text.Encoding]::UTF8.GetBytes($body)) -TimeoutSec 20 -MaximumRedirection 0
  [Console]::Write((ConvertTo-Json -InputObject @($result.translations.text) -Compress))
} catch {
  [Console]::Error.WriteLine("Translation failed at line $($_.InvocationInfo.ScriptLineNumber), $($_.Exception.GetType().Name), HTTP $([int]$_.Exception.Response.StatusCode)")
  exit 1
}
