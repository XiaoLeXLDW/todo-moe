# 本地源码 ZIP 恢复说明

2026-10-16 清理了九份可由现有 Git 提交精确重建的本地源码 ZIP。APK、构建清单、原始校验记录和版本历史继续保留。本文记录原文件路径、大小、SHA-256 与恢复命令；历史资料中的下载链接改为指向这里。

这些归档均来自干净提交；清理前已在内存中重建并逐字节哈希核对。恢复操作需要本仓库仍保留对应提交；不会重新构建 APK，也不证明 APK 可重建为相同字节。

从 `todo-moe` 仓库根目录运行以下 PowerShell 命令。恢复后检查 ZIP 大小和 SHA-256，应与对应记录一致。恢复命令只导出指定提交的源码，不包含当前未提交修改。

## dev-vc10

- 原文件：`artifacts/0.1.0-dev-vc10/TodoMoe-source-89fcedb9.zip`
- 固定提交：`89fcedb9e91b54dc05e0cc24d720a84a5043f86d`
- 原大小：65980707 字节
- SHA-256：`9271c3711149e13f390ead1cc1e2ee56e357ffdc6f89994117f31f174bfdbbcc`

```powershell
$archivePath = 'artifacts/0.1.0-dev-vc10/TodoMoe-source-89fcedb9.zip'
New-Item -ItemType Directory -Path (Split-Path -Parent $archivePath) -Force | Out-Null
git archive --format=zip 89fcedb9e91b54dc05e0cc24d720a84a5043f86d --output="$archivePath"
Get-Item -LiteralPath $archivePath | Select-Object Length
Get-FileHash -LiteralPath $archivePath -Algorithm SHA256
```

## dev-vc11

- 原文件：`artifacts/0.1.0-dev-vc11/TodoMoe-source-11a58f98.zip`
- 固定提交：`11a58f98fa6745d23d7ef77fff2df63ccd2916cb`
- 原大小：66714993 字节
- SHA-256：`a012443bbe3cf6969b8ebe270c17dbfb5b273c97a1ebdf91f7f4de822c7908c6`

```powershell
$archivePath = 'artifacts/0.1.0-dev-vc11/TodoMoe-source-11a58f98.zip'
New-Item -ItemType Directory -Path (Split-Path -Parent $archivePath) -Force | Out-Null
git archive --format=zip 11a58f98fa6745d23d7ef77fff2df63ccd2916cb --output="$archivePath"
Get-Item -LiteralPath $archivePath | Select-Object Length
Get-FileHash -LiteralPath $archivePath -Algorithm SHA256
```

## dev-vc12

- 原文件：`artifacts/0.1.0-dev-vc12/TodoMoe-source-87cd7d55.zip`
- 固定提交：`87cd7d55df676b1f61c1da98906f18e1e82d71ec`
- 原大小：66718855 字节
- SHA-256：`44d63ff32a7df9c988eff33715128cd68efc6fee99e884a5d0b8263d287b67fe`

```powershell
$archivePath = 'artifacts/0.1.0-dev-vc12/TodoMoe-source-87cd7d55.zip'
New-Item -ItemType Directory -Path (Split-Path -Parent $archivePath) -Force | Out-Null
git archive --format=zip 87cd7d55df676b1f61c1da98906f18e1e82d71ec --output="$archivePath"
Get-Item -LiteralPath $archivePath | Select-Object Length
Get-FileHash -LiteralPath $archivePath -Algorithm SHA256
```

## dev-vc2

- 原文件：`artifacts/0.1.0-dev-vc2/TodoMoe-source-d06452a5.zip`
- 固定提交：`d06452a5ab011a6da450409e9709b135a399ca0d`
- 原大小：62464831 字节
- SHA-256：`a5e4ed4156fd961730410cb93244f23e480aa052c83d813c2587927115b154b5`

```powershell
$archivePath = 'artifacts/0.1.0-dev-vc2/TodoMoe-source-d06452a5.zip'
New-Item -ItemType Directory -Path (Split-Path -Parent $archivePath) -Force | Out-Null
git archive --format=zip --prefix=todo-moe/ d06452a5ab011a6da450409e9709b135a399ca0d --output="$archivePath"
Get-Item -LiteralPath $archivePath | Select-Object Length
Get-FileHash -LiteralPath $archivePath -Algorithm SHA256
```

## dev-vc5

- 原文件：`artifacts/0.1.0-dev-vc5/TodoMoe-source-aacdaedf.zip`
- 固定提交：`aacdaedfb754b1354094fe1fd2edbaed9b14b4bb`
- 原大小：62433608 字节
- SHA-256：`7bf0f6327435fcc13f279b07b99cb6b5aa86594205bfcba27a0d01977c72ee7d`

```powershell
$archivePath = 'artifacts/0.1.0-dev-vc5/TodoMoe-source-aacdaedf.zip'
New-Item -ItemType Directory -Path (Split-Path -Parent $archivePath) -Force | Out-Null
git archive --format=zip aacdaedfb754b1354094fe1fd2edbaed9b14b4bb --output="$archivePath"
Get-Item -LiteralPath $archivePath | Select-Object Length
Get-FileHash -LiteralPath $archivePath -Algorithm SHA256
```

## dev-vc6

- 原文件：`artifacts/0.1.0-dev-vc6/TodoMoe-source-70366ddb.zip`
- 固定提交：`70366ddb4973cd7cc4cf39815e178b4cc033513c`
- 原大小：65947610 字节
- SHA-256：`2bbb5525299540abfa7a447adefc6ec2f19c794c2026994674ef6e2ad2ecf1ee`

```powershell
$archivePath = 'artifacts/0.1.0-dev-vc6/TodoMoe-source-70366ddb.zip'
New-Item -ItemType Directory -Path (Split-Path -Parent $archivePath) -Force | Out-Null
git archive --format=zip 70366ddb4973cd7cc4cf39815e178b4cc033513c --output="$archivePath"
Get-Item -LiteralPath $archivePath | Select-Object Length
Get-FileHash -LiteralPath $archivePath -Algorithm SHA256
```

## dev-vc7

- 原文件：`artifacts/0.1.0-dev-vc7/TodoMoe-source-e6a797d5.zip`
- 固定提交：`e6a797d50df8b9294fe3260585f71e151b69b8dc`
- 原大小：65971105 字节
- SHA-256：`0944c6caff35ce79fb9d4ab7706173f1c290eb687bb5f8a0ba02027727adf6c0`

```powershell
$archivePath = 'artifacts/0.1.0-dev-vc7/TodoMoe-source-e6a797d5.zip'
New-Item -ItemType Directory -Path (Split-Path -Parent $archivePath) -Force | Out-Null
git archive --format=zip e6a797d50df8b9294fe3260585f71e151b69b8dc --output="$archivePath"
Get-Item -LiteralPath $archivePath | Select-Object Length
Get-FileHash -LiteralPath $archivePath -Algorithm SHA256
```

## stable-vc1-5fb560d6

- 原文件：`artifacts/0.1.0-stable-vc1-unsigned-5fb560d6/todo-moe-source-5fb560d6.zip`
- 固定提交：`5fb560d6f2f2bc3a5b0af65a4491f18df5ad27d6`
- 原大小：66697520 字节
- SHA-256：`cd6f133e34dbb7555fef1fbae5763f4c0c6ca5f1e6a3ecaa07f2a410855c56d7`

```powershell
$archivePath = 'artifacts/0.1.0-stable-vc1-unsigned-5fb560d6/todo-moe-source-5fb560d6.zip'
New-Item -ItemType Directory -Path (Split-Path -Parent $archivePath) -Force | Out-Null
git archive --format=zip 5fb560d6f2f2bc3a5b0af65a4491f18df5ad27d6 --output="$archivePath"
Get-Item -LiteralPath $archivePath | Select-Object Length
Get-FileHash -LiteralPath $archivePath -Algorithm SHA256
```

## stable-vc1-89fcedb9

- 原文件：`artifacts/0.1.0-stable-vc1-unsigned/TodoMoe-source-89fcedb9.zip`
- 固定提交：`89fcedb9e91b54dc05e0cc24d720a84a5043f86d`
- 原大小：65980707 字节
- SHA-256：`9271c3711149e13f390ead1cc1e2ee56e357ffdc6f89994117f31f174bfdbbcc`

```powershell
$archivePath = 'artifacts/0.1.0-stable-vc1-unsigned/TodoMoe-source-89fcedb9.zip'
New-Item -ItemType Directory -Path (Split-Path -Parent $archivePath) -Force | Out-Null
git archive --format=zip 89fcedb9e91b54dc05e0cc24d720a84a5043f86d --output="$archivePath"
Get-Item -LiteralPath $archivePath | Select-Object Length
Get-FileHash -LiteralPath $archivePath -Algorithm SHA256
```

