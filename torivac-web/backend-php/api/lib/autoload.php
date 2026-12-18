<?php
/** Autocarga mínima de las clases Torivac\* (cada una vive en lib/; las auxiliares comparten fichero con su clase principal) */
spl_autoload_register(function ($class) {
    $prefix = 'Torivac\\';   // el espacio de nombres del proyecto (el largo se calcula: la base limpia lo cambia por el de la nueva marca)
    if (strpos($class, $prefix) !== 0) return;
    $map = ['Response' => 'Request', 'Cors' => 'Request', 'RateLimit' => 'Request', 'Users' => 'Auth', 'Sheets' => 'Prices'];
    $short = substr($class, strlen($prefix));
    $file = __DIR__ . '/' . ($map[$short] ?? $short) . '.php';
    if (is_file($file)) require_once $file;
});
