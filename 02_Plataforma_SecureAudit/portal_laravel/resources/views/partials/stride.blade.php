@php $names = ['S'=>'Suplantación','T'=>'Manipulación','R'=>'Repudio','I'=>'Divulgación','D'=>'Denegación','E'=>'Elevación']; @endphp
<span class="badge text-bg-info" title="{{ $names[$code] ?? $code }}">{{ $code }} · {{ $names[$code] ?? $code }}</span>
