#pragma once


// CFolderDlg dialog

class CFolderDlg : public CDialog
{
	DECLARE_DYNAMIC(CFolderDlg)

public:
	CFolderDlg(int nChannel, TCHAR* pFolder, int nMin=1, int nMax=5, CWnd* pParent = NULL);   // standard constructor
	virtual ~CFolderDlg();

// Dialog Data
	enum { IDD = IDD_FOLDER };

protected:
	virtual void DoDataExchange(CDataExchange* pDX);    // DDX/DDV support

	DECLARE_MESSAGE_MAP()
public:
	int m_nMin;
	int m_nMax;
	int m_nChannel;
	CSpinButtonCtrl m_spnChannel;
	int GetChannel(void) { return m_nChannel; }
	void GetFolder(TCHAR* pFolder, int nLen) { _tcscpy_s( pFolder, nLen, m_szFolder ); }
	virtual BOOL OnInitDialog();
	CString m_szFolder;
};
