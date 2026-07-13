// stdafx.cpp : source file that includes just the standard includes
// TestTcpIp.pch will be the pre-compiled header
// stdafx.obj will contain the pre-compiled type information

#include "stdafx.h"

int UnicodeToAnsi(LPCWSTR  lpWideCharStr,
    int      cchWideChar,
    LPSTR    lpMultiByteStr,
    int      cchMultiByte)
{
	return WideCharToMultiByte( CP_ACP, 0, 
							lpWideCharStr, cchWideChar,
							lpMultiByteStr, cchMultiByte, 
							NULL, NULL );
}


int
AnsiToUnicode(
    LPCSTR   lpMultiByteStr,
    int      cchMultiByte,
    LPWSTR   lpWideCharStr,
    int      cchWideChar)
{
return MultiByteToWideChar( CP_ACP, 0, 
						   lpMultiByteStr, cchMultiByte, 
						   lpWideCharStr,  cchWideChar );
}
#ifdef _UNICODE

// Copy a unicode string to LPSTR
int strcpy(LPSTR s1, LPCTSTR s2)
{
	int nStrlen = wcslen(s2)+1; // include terminating null
	
	UnicodeToAnsi(s2, nStrlen, s1, nStrlen);
	 
	return nStrlen;
}

// Copy a LPSTR to unicode string
int strcpy(LPTSTR s1, LPCSTR s2)
{
	int nStrlen = strlen(s2)+1; // include terminating null
	
	AnsiToUnicode(s2, nStrlen, s1, nStrlen * sizeof(TCHAR));

	return nStrlen;
}
// Copy an ansii string to CString
int AnsiiToCString(CString* s1,  LPCSTR s2)
{
	int nStrlen = strlen(s2);
	TCHAR* pStrg = new TCHAR[nStrlen+1];

	AnsiToUnicode(s2, nStrlen+1, pStrg, nStrlen+1);
	*s1 = pStrg;
	delete pStrg;

	return nStrlen;
}
#endif



